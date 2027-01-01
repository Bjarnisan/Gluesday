// Gluesday.exe, what the shortcuts of an installed Gluesday start: it starts the helper without a window and opens the
// app window, as start.ps1 does for a copy from Git (the window as soon as the helper takes calls, and no Python that
// only looks). It also removes the program (Settings > Installed apps > Remove).
//
//   Gluesday.exe              start and open
//   Gluesday.exe /noopen      start the helper only (after an update: the window is open already)
//   Gluesday.exe /stop        stop this folder's helper
//   Gluesday.exe /uninstall [/quiet]
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Gluesday")]
[assembly: AssemblyProduct("Gluesday")]

namespace Gluesday
{
    internal static class Launcher
    {
        [STAThread]
        static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            var quiet = Common.Arg(args, "quiet") != null;
            try
            {
                var dir = Common.Arg(args, "dir") ?? Path.GetDirectoryName(Application.ExecutablePath);
                dir = Common.FullDir(dir);
                if (Common.Arg(args, "uninstall") != null) return Uninstall.Run(dir, quiet, Common.Arg(args, "moved") != null);
                if (Common.Arg(args, "stop") != null) { Common.StopHelper(dir); return 0; }
                return Start(dir, Common.Arg(args, "noopen") != null, quiet);
            }
            catch (Exception e)
            {
                Common.Log("setup.log", "Gluesday.exe: " + e);
                if (!quiet) Say("Gluesday could not be started: " + e.Message);
                return 1;
            }
        }

        public static void Say(string words)
        {
            MessageBox.Show(words, Common.Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        static int Start(string dir, bool noOpen, bool quiet)
        {
            var logs = Common.LogDir;
            Process started = null;
            // two clicks on the shortcut start one helper
            using (var one = new Mutex(false, "Local\\Gluesday-start-" + Common.Port))
            {
                bool mine;
                try { mine = one.WaitOne(60000); }
                catch (AbandonedMutexException) { mine = true; }
                try
                {
                    if (!Common.PortTaken())
                    {
                        if (Common.Helpers(dir).Count == 0) started = Common.StartHelper(dir);
                        var until = DateTime.UtcNow.AddSeconds(90);
                        while (!Common.PortTaken() && (started == null || !started.HasExited) && DateTime.UtcNow < until) Thread.Sleep(40);
                        if (!Common.PortTaken())
                        {
                            if (!quiet) Say("Gluesday did not start. The logs are in\n" + logs);
                            return 1;
                        }
                    }
                    else if (Common.Helpers(dir).Count == 0)
                    {
                        if (!quiet) Say("Another copy of Gluesday (or another program) is using port " + Common.Port + ".\nClose it, then start Gluesday again.");
                        return 1;
                    }
                }
                finally { if (mine) one.ReleaseMutex(); }
            }
            if (!noOpen) Common.OpenWindow();
            // a helper that fell over while loading is told
            if (started == null) return 0;
            var end = DateTime.UtcNow.AddSeconds(90);
            while (!started.HasExited && DateTime.UtcNow < end)
            {
                if (Healthy()) return 0;
                Thread.Sleep(200);
            }
            if (!quiet) Say("Gluesday did not start. The logs are in\n" + logs);
            return 1;
        }

        static bool Healthy()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(Common.Url + "api/health");
                req.Proxy = null;
                req.Timeout = 3000;
                using (var r = (HttpWebResponse)req.GetResponse()) return r.StatusCode == HttpStatusCode.OK;
            }
            catch (WebException) { return false; }
        }
    }

    // Removing the program never removes cards, and says where they are.
    internal static class Uninstall
    {
        public static int Run(string dir, bool quiet, bool moved)
        {
            if (!File.Exists(Path.Combine(dir, Common.Marker)))
            {
                if (!quiet) Launcher.Say("Gluesday was not installed in " + dir);
                return 1;
            }
            if (!moved)
            {
                if (!quiet && MessageBox.Show("Remove Gluesday from this computer?\n\nYour cards are not removed. They are in\n" + Common.CardsDir,
                    "Remove Gluesday", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 2;
                // a program cannot delete the folder it runs from: a copy of it does that
                var temp = Path.Combine(Path.GetTempPath(), "gluesday-remove-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(temp);
                var copy = Path.Combine(temp, "Gluesday-Remove.exe");
                File.Copy(Application.ExecutablePath, copy);
                var psi = new ProcessStartInfo(copy, "/uninstall /moved \"/dir=" + dir + "\"" + (quiet ? " /quiet" : ""));
                psi.UseShellExecute = false;
                psi.WorkingDirectory = temp;
                Process.Start(psi);
                return 0;
            }
            var info = Installed.Read(dir);
            Common.StopHelper(dir);
            var files = Common.Listed(dir);
            files.Add(Common.FileList);
            files.Add(Common.Marker);
            if (info != null)
            {
                foreach (var link in info.Shortcuts) Common.TryDelete(link);
                // only the row that names this folder
                using (var key = Registry.CurrentUser.OpenSubKey(info.RegKey))
                {
                    var at = key == null ? null : key.GetValue("InstallLocation") as string;
                    if (at != null && string.Equals(at, dir, StringComparison.OrdinalIgnoreCase)) Registry.CurrentUser.DeleteSubKey(info.RegKey, false);
                }
            }
            Thread.Sleep(500); // (the copy that started this one is ending)
            Common.RemoveListed(dir, files);
            Common.Log("setup.log", "removed from " + dir);
            if (!quiet) Launcher.Say("Gluesday is removed.\n\nYour cards are still in\n" + Common.CardsDir);
            // this copy goes a moment after it has ended
            var me = Path.GetDirectoryName(Application.ExecutablePath);
            if (Path.GetFileName(me).StartsWith("gluesday-remove-", StringComparison.Ordinal))
            {
                var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/d /c ping -n 3 127.0.0.1 >nul & rmdir /s /q \"" + me + "\"");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WorkingDirectory = Environment.SystemDirectory;
                Process.Start(psi);
            }
            return 0;
        }
    }
}
