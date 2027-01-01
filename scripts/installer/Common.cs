// What Gluesday.exe (Launcher.cs) and the setup program (Setup.cs) both do: where things are, the helper that runs
// from a folder, starting it. Compiled with the C# compiler Windows has itself (build.ps1), so this is C# 5.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.NetworkInformation;
using System.Text;
using System.Threading;

namespace Gluesday
{
    internal static class Common
    {
        public const string Name = "Gluesday";
        // written by the setup program into the folder it made: the helper (backend/updates.py) knows by it too
        public const string Marker = "gluesday-installed.json";
        // every file the setup put there, with its size and SHA-256: what an update and Remove may take away
        public const string FileList = "gluesday-files.txt";
        public const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Gluesday";

        static string Env(string name)
        {
            var v = Environment.GetEnvironmentVariable(name);
            return string.IsNullOrEmpty(v) ? null : v;
        }

        public static string LogDir
        {
            get { return Env("CCC_LOG_DIR") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Gluesday\logs"); }
        }

        // Windows says where Documents really is (it may be moved, to OneDrive for one)
        public static string CardsDir
        {
            get { return Env("CCC_PROJECTS_DIR") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), Name); }
        }

        public static int Port
        {
            get
            {
                int p;
                return int.TryParse(Env("CCC_PORT"), out p) && p > 0 && p < 65536 ? p : 8765;
            }
        }

        public static string Url { get { return "http://127.0.0.1:" + Port + "/"; } }

        public static void Log(string file, string line)
        {
            try
            {
                Directory.CreateDirectory(LogDir);
                File.AppendAllText(Path.Combine(LogDir, file), DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + line + Environment.NewLine, Encoding.UTF8);
            }
            catch (Exception) { }
        }

        // The value of "/name=value", "" for "/name", null when it is not there.
        public static string Arg(string[] args, string name)
        {
            foreach (var a in args)
            {
                if (string.Equals(a, "/" + name, StringComparison.OrdinalIgnoreCase)) return "";
                if (a.StartsWith("/" + name + "=", StringComparison.OrdinalIgnoreCase)) return a.Substring(name.Length + 2).Trim('"');
            }
            return null;
        }

        public static string FullDir(string dir) { return Path.GetFullPath(dir).TrimEnd('\\', '/'); }

        public static string Python(string dir) { return Path.Combine(dir, @"python\python.exe"); }

        // The helper of this folder and no other: a process whose program is exactly this folder's python.exe.
        public static List<Process> Helpers(string dir)
        {
            var found = new List<Process>();
            var mine = Python(FullDir(dir));
            foreach (var p in Process.GetProcessesByName("python"))
            {
                try
                {
                    if (string.Equals(p.MainModule.FileName, mine, StringComparison.OrdinalIgnoreCase)) found.Add(p);
                }
                catch (Exception) { } // another user's process, or one that has just ended
            }
            return found;
        }

        // Stops it as start.ps1 -Stop does: the marker goes first, so that a deliberate stop is not reported as a crash.
        public static bool StopHelper(string dir)
        {
            var running = Helpers(dir);
            if (running.Count == 0) return false;
            try { File.Delete(Path.Combine(LogDir, "backend.running")); }
            catch (Exception) { }
            foreach (var p in running)
            {
                try { p.Kill(); p.WaitForExit(15000); }
                catch (Exception) { }
            }
            return true;
        }

        public static bool PortTaken()
        {
            foreach (var at in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
                if (at.Port == Port) return true;
            return false;
        }

        // The helper, without a window, its two outputs into the logs. Returns the cmd.exe that waits for it.
        public static Process StartHelper(string dir)
        {
            Directory.CreateDirectory(LogDir);
            var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"));
            psi.Arguments = "/d /c \"\"" + Python(dir) + "\" -u -B \"" + Path.Combine(dir, @"backend\server.py") + "\" 1>>\""
                + Path.Combine(LogDir, "console.out.log") + "\" 2>>\"" + Path.Combine(LogDir, "console.err.log") + "\"\"";
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            // (not the installed folder: a program that stands in it would hold back its replacement)
            psi.WorkingDirectory = LogDir;
            psi.EnvironmentVariables["CCC_LAUNCHED_BY"] = "start.ps1";
            psi.EnvironmentVariables["CCC_PROJECTS_DIR"] = CardsDir;
            psi.EnvironmentVariables["CCC_LOG_DIR"] = LogDir;
            return Process.Start(psi);
        }

        // Edge as an app window, else the standard browser.
        public static void OpenWindow()
        {
            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            foreach (var root in new[] { Env("ProgramFiles(x86)"), Env("ProgramW6432"), Env("ProgramFiles") })
            {
                if (root == null) continue;
                var edge = Path.Combine(root, @"Microsoft\Edge\Application\msedge.exe");
                if (!File.Exists(edge)) continue;
                var psi = new ProcessStartInfo(edge, "--app=" + Url);
                psi.UseShellExecute = false;
                psi.WorkingDirectory = home;
                Process.Start(psi);
                return;
            }
            var open = new ProcessStartInfo(Url);
            open.WorkingDirectory = home;
            Process.Start(open);
        }

        // Deletes a folder's listed files, Python's compiled copies and the folders that are empty then. Anything else in
        // it (a card somebody put there) stays, and with it its folder. Cards are never deleted, listed or not.
        public static void RemoveListed(string dir, IEnumerable<string> relative)
        {
            foreach (var rel in relative)
            {
                var path = Inside(dir, rel);
                if (path == null || IsCard(path)) continue;
                TryDelete(path);
            }
            Sweep(dir);
        }

        static void Sweep(string dir)
        {
            if (!Directory.Exists(dir)) return;
            try
            {
                foreach (var sub in Directory.GetDirectories(dir))
                {
                    // (a link is not followed)
                    if ((File.GetAttributes(sub) & FileAttributes.ReparsePoint) != 0) continue;
                    if (Path.GetFileName(sub) == "__pycache__")
                        foreach (var f in Directory.GetFiles(sub, "*.pyc")) TryDelete(f);
                    Sweep(sub);
                }
                if (Directory.GetFileSystemEntries(dir).Length == 0) Directory.Delete(dir);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        public static void TryDelete(string file)
        {
            for (var i = 0; i < 20; i++)
            {
                try
                {
                    if (File.Exists(file)) { File.SetAttributes(file, FileAttributes.Normal); File.Delete(file); }
                    return;
                }
                catch (Exception) { Thread.Sleep(250); } // a program that is just ending still holds it
            }
        }

        public static bool IsCard(string path)
        {
            var ext = Path.GetExtension(path).ToLowerInvariant();
            return ext == ".gluesday" || ext == ".xmascard";
        }

        // dir + relative, or null when that would lie outside dir.
        public static string Inside(string dir, string relative)
        {
            var root = FullDir(dir) + "\\";
            var full = Path.GetFullPath(Path.Combine(root, relative.Replace('/', '\\')));
            return full.StartsWith(root, StringComparison.OrdinalIgnoreCase) ? full : null;
        }

        // The paths in a folder's file list ("sha256 size path" on every line).
        public static List<string> Listed(string dir)
        {
            var paths = new List<string>();
            var list = Path.Combine(dir, FileList);
            if (!File.Exists(list)) return paths;
            foreach (var line in File.ReadAllLines(list, Encoding.UTF8))
            {
                var parts = line.Split(new[] { ' ' }, 3);
                if (parts.Length == 3) paths.Add(parts[2]);
            }
            return paths;
        }
    }
}
