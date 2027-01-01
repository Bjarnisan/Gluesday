// Gluesday-Setup-x64.exe / -arm64.exe: installs for the one user, no administrator. The program is a zip inside the exe.
//
//   /quiet            no window
//   /dir=FOLDER       where (default %LOCALAPPDATA%\Programs\Gluesday, or where it is installed already)
//   /nostart          do not start Gluesday afterwards        /noopen   start the helper, no window (the update)
//   /nodesktop        no shortcut on the desktop              /update   keep what was chosen before
//   /cards=FOLDER     copy the cards of an older copy (its folder, or its projects folder)
//   /shortcuts=FOLDER and /regkey=KEY   another place for the shortcuts and the row under Installed apps (tests)
//
// The new files go into a folder beside the old one and take its place at the end: if anything goes wrong before that,
// the old version is whole and starts. Cards are only ever copied.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Management;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Gluesday Setup")]
[assembly: AssemblyProduct("Gluesday")]

namespace Gluesday
{
    public class Options
    {
        public string Dir;
        public bool Desktop = true;
        public string CardsFrom;            // an older copy whose cards are copied, or null
        public string ShortcutsAt = "";
        public string RegKey;
    }

    public static class Payload
    {
        public static string Read(string name)
        {
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            {
                if (s == null) return "";
                using (var r = new StreamReader(s)) return r.ReadToEnd().Trim();
            }
        }

        public static string Version { get { return Read("version.txt"); } }
        public static string Arch { get { return Read("arch.txt"); } }
    }

    public class Installer
    {
        readonly Options o;
        readonly Action<int, string> tell; // percent, words
        public string Warning;             // installed, but something beside it did not work
        public int CardsCopied;

        public Installer(Options options, Action<int, string> progress)
        {
            o = options;
            tell = progress;
        }

        static void Log(string line) { Common.Log("setup.log", line); }

        public static bool MayInstallInto(string dir)
        {
            if (Path.GetPathRoot(dir).TrimEnd('\\') == dir) return false;
            if (File.Exists(dir)) return false;
            return !Directory.Exists(dir) || Directory.GetFileSystemEntries(dir).Length == 0 || File.Exists(Path.Combine(dir, Common.Marker));
        }

        public void Run()
        {
            var dir = Common.FullDir(o.Dir);
            if (!MayInstallInto(dir)) throw new InvalidOperationException("The folder is not empty and Gluesday was not installed there:\n" + dir);
            if (Payload.Arch == "arm64" && NativeArch() != "ARM64") throw new InvalidOperationException("This setup is for ARM computers. Take Gluesday-Setup-x64.exe.");
            var before = Installed.Read(dir);
            var fresh = dir + ".new-" + Process.GetCurrentProcess().Id;
            var aside = dir + ".old-" + DateTime.Now.ToString("yyyyMMdd-HHmmss");
            var stopped = false;
            var swapped = false;
            try
            {
                Log("installing " + Payload.Version + " (" + Payload.Arch + ") into " + dir);
                Directory.CreateDirectory(fresh);
                Unpack(fresh);
                tell(80, "Trying the new files…");
                Try(fresh);

                tell(85, "Putting it in place…");
                stopped = Common.StopHelper(dir);
                if (Directory.Exists(dir)) Move(dir, aside);
                try { Move(fresh, dir); }
                catch (Exception)
                {
                    if (Directory.Exists(aside)) Move(aside, dir);
                    throw;
                }
                swapped = true;
            }
            finally
            {
                if (!swapped)
                {
                    // only what this run made
                    try { if (Directory.Exists(fresh)) Directory.Delete(fresh, true); }
                    catch (Exception e) { Log("could not remove " + fresh + ": " + e.Message); }
                    if (stopped) Restart(dir);
                }
            }

            if (Directory.Exists(aside)) Retire(aside, dir);
            tell(90, "Shortcuts…");
            try { Register(dir, before); }
            catch (Exception e)
            {
                Log("shortcuts: " + e);
                Warning = "Gluesday is installed, but the shortcuts could not be made: " + e.Message;
            }
            if (o.CardsFrom != null)
            {
                tell(95, "Copying your cards…");
                try { CardsCopied = Cards.Copy(o.CardsFrom, Common.CardsDir); Log(CardsCopied + " card(s) copied from " + o.CardsFrom); }
                catch (Exception e)
                {
                    Log("cards: " + e);
                    Warning = "Gluesday is installed, but not all cards could be copied: " + e.Message + "\nThe old ones are still where they were.";
                }
            }
            tell(100, "Done");
            Log("installed " + Payload.Version);
        }

        static void Restart(string dir)
        {
            try
            {
                var exe = Path.Combine(dir, "Gluesday.exe");
                if (!File.Exists(exe)) return;
                var psi = new ProcessStartInfo(exe, "/noopen /quiet");
                psi.UseShellExecute = false;
                psi.WorkingDirectory = Common.LogDir;
                Process.Start(psi);
                Log("the version that was there is started again");
            }
            catch (Exception e) { Log("could not start the old version again: " + e.Message); }
        }

        // Every file is checked against the payload's own list: a damaged download installs nothing.
        void Unpack(string into)
        {
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            using (var zip = new ZipArchive(s, ZipArchiveMode.Read))
            {
                var list = zip.GetEntry(Common.FileList);
                if (list == null) throw new InvalidDataException("The setup file is damaged (no file list).");
                list.ExtractToFile(Path.Combine(into, Common.FileList));
                var lines = File.ReadAllLines(Path.Combine(into, Common.FileList), Encoding.UTF8);
                var buffer = new byte[1 << 17];
                for (var i = 0; i < lines.Length; i++)
                {
                    var parts = lines[i].Split(new[] { ' ' }, 3);
                    var entry = zip.GetEntry(parts[2]);
                    var target = Common.Inside(into, parts[2]);
                    if (entry == null || target == null) throw new InvalidDataException("The setup file is damaged (" + parts[2] + ").");
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    long size = 0;
                    using (var sha = SHA256.Create())
                    {
                        using (var from = entry.Open())
                        using (var to = File.Create(target))
                        {
                            int n;
                            while ((n = from.Read(buffer, 0, buffer.Length)) > 0)
                            {
                                to.Write(buffer, 0, n);
                                sha.TransformBlock(buffer, 0, n, null, 0);
                                size += n;
                            }
                        }
                        sha.TransformFinalBlock(buffer, 0, 0);
                        if (size.ToString() != parts[1] || BitConverter.ToString(sha.Hash).Replace("-", "").ToLowerInvariant() != parts[0])
                            throw new InvalidDataException("The setup file is damaged (" + parts[2] + ").");
                    }
                    if (i % 50 == 0) tell(5 + 75 * i / lines.Length, "Unpacking…");
                }
            }
        }

        // Before anything old is touched: does the new helper's Python load what it needs?
        static void Try(string dir)
        {
            var code = "import sys; sys.path.insert(0, 'backend'); import fastapi, uvicorn, starlette, pydantic, multipart, psutil, PIL.Image; "
                + "import guard, applog, updates; compile(open('backend/server.py', encoding='utf-8').read(), 'server.py', 'exec')";
            var psi = new ProcessStartInfo(Common.Python(dir), "-c \"" + code + "\""); // (what it compiles makes the first start quick)
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WorkingDirectory = dir;
            psi.RedirectStandardError = true;
            using (var p = Process.Start(psi))
            {
                var said = new StringBuilder();
                p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) said.AppendLine(e.Data); };
                p.BeginErrorReadLine();
                if (!p.WaitForExit(180000)) { p.Kill(); throw new InvalidDataException("The new version does not start."); }
                p.WaitForExit();
                if (p.ExitCode != 0)
                {
                    Log("the new files were tried: " + said);
                    throw new InvalidDataException("The new version does not start on this computer. Nothing was changed.");
                }
            }
        }

        static void Move(string from, string to)
        {
            for (var i = 0; ; i++)
            {
                try { Directory.Move(from, to); return; }
                catch (IOException) { if (i >= 40) throw new IOException("A file is in use in " + from + ". Close Gluesday and try again."); }
                catch (UnauthorizedAccessException) { if (i >= 40) throw; }
                Thread.Sleep(250);
            }
        }

        // The old folder: what the setup had put there goes. Anything else in it is copied over, and stays in the old one.
        static void Retire(string aside, string dir)
        {
            try
            {
                var listed = new HashSet<string>(Common.Listed(aside), StringComparer.OrdinalIgnoreCase);
                listed.Add(Common.FileList);
                listed.Add(Common.Marker);
                foreach (var file in Directory.GetFiles(aside, "*", SearchOption.AllDirectories))
                {
                    var rel = file.Substring(aside.Length + 1).Replace('\\', '/');
                    if (listed.Contains(rel) || rel.Contains("__pycache__/")) continue;
                    var to = Common.Inside(dir, rel);
                    if (to == null || File.Exists(to)) continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(to));
                    File.Copy(file, to);
                    Log("kept " + rel);
                }
                Common.RemoveListed(aside, listed);
            }
            catch (Exception e) { Log("the old folder " + aside + " could not be cleared: " + e.Message); }
        }

        static void Shortcut(string link, string target)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(link));
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic s = shell.CreateShortcut(link);
            s.TargetPath = target;
            s.WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            s.Description = "Cards that look cut out and glued by hand";
            s.Save();
        }

        void Register(string dir, Installed before)
        {
            var exe = Path.Combine(dir, "Gluesday.exe");
            var info = new Installed();
            info.Version = Payload.Version;
            info.Arch = Payload.Arch;
            info.RegKey = o.RegKey;
            info.ShortcutsAt = o.ShortcutsAt;
            info.Desktop = o.Desktop;
            var menu = o.ShortcutsAt == "" ? Environment.GetFolderPath(Environment.SpecialFolder.Programs) : Path.Combine(o.ShortcutsAt, "Programs");
            var desk = o.ShortcutsAt == "" ? Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) : Path.Combine(o.ShortcutsAt, "Desktop");
            info.Shortcuts.Add(Path.Combine(menu, "Gluesday.lnk"));
            if (o.Desktop) info.Shortcuts.Add(Path.Combine(desk, "Gluesday.lnk"));
            // (noted first: Remove then knows of them also if one fails)
            info.Write(dir);
            if (before != null)
                foreach (var old in before.Shortcuts)
                    if (!info.Shortcuts.Contains(old)) Common.TryDelete(old);
            foreach (var link in info.Shortcuts) Shortcut(link, exe);

            long bytes = 0;
            foreach (var file in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) bytes += new FileInfo(file).Length;
            using (var key = Registry.CurrentUser.CreateSubKey(o.RegKey))
            {
                key.SetValue("DisplayName", "Gluesday");
                key.SetValue("DisplayVersion", Payload.Version);
                key.SetValue("Publisher", "Gluesday");
                key.SetValue("DisplayIcon", exe);
                key.SetValue("InstallLocation", dir);
                key.SetValue("UninstallString", "\"" + exe + "\" /uninstall");
                key.SetValue("QuietUninstallString", "\"" + exe + "\" /uninstall /quiet");
                key.SetValue("EstimatedSize", (int)(bytes / 1024), RegistryValueKind.DWord);
                key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }

        internal static string NativeArch()
        {
            using (var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"))
                return key == null ? "" : ((key.GetValue("PROCESSOR_ARCHITECTURE") as string) ?? "").ToUpperInvariant();
        }
    }

    // The cards of an older copy (from Git): found, counted and COPIED; none is moved or written over.
    public static class Cards
    {
        static string Folder(string at)
        {
            var projects = Path.Combine(at, "projects");
            return File.Exists(Path.Combine(at, "start.ps1")) || Directory.Exists(projects) ? projects : at;
        }

        public static List<string> In(string at)
        {
            var found = new List<string>();
            var folder = Folder(at);
            if (!Directory.Exists(folder)) return found;
            // (the folder's own files: not what it keeps in .trash and .backups)
            foreach (var f in Directory.GetFiles(folder))
                if (Common.IsCard(f)) found.Add(f);
            return found;
        }

        static bool Same(string a, string b)
        {
            if (new FileInfo(a).Length != new FileInfo(b).Length) return false;
            using (var x = File.OpenRead(a))
            using (var y = File.OpenRead(b))
            using (var sha = SHA256.Create())
                return Convert.ToBase64String(sha.ComputeHash(x)) == Convert.ToBase64String(sha.ComputeHash(y));
        }

        // A name that is taken gets a number. A card that is there already, the same to the byte, is not copied again.
        public static int Copy(string from, string to)
        {
            var copied = 0;
            var cards = In(from);
            if (cards.Count == 0) return 0;
            Directory.CreateDirectory(to);
            foreach (var card in cards)
            {
                var name = Path.GetFileNameWithoutExtension(card);
                var ext = Path.GetExtension(card);
                for (var i = 1; ; i++)
                {
                    var tried = i == 1 ? name : name + " " + i;
                    var target = Path.Combine(to, tried + ext);
                    // (a .gluesday and a .xmascard of one name are one card to the app)
                    var there = new[] { Path.Combine(to, tried + ".gluesday"), Path.Combine(to, tried + ".xmascard") };
                    var taken = false;
                    var same = false;
                    foreach (var t in there)
                        if (File.Exists(t)) { taken = true; same = same || Same(card, t); }
                    if (same) break;
                    if (taken) continue;
                    File.Copy(card, target, false);
                    copied++;
                    break;
                }
            }
            return copied;
        }

        // Where an older copy is likely to be: one that runs now, and the usual folders. The first with cards.
        public static string Find()
        {
            var tried = new List<string>();
            try
            {
                using (var search = new ManagementObjectSearcher("SELECT CommandLine FROM Win32_Process WHERE Name = 'python.exe'"))
                    foreach (ManagementObject p in search.Get())
                    {
                        var m = Regex.Match((p["CommandLine"] as string) ?? "", @"([A-Za-z]:\\[^""]*?)\\backend\\server\.py");
                        if (m.Success) tried.Add(m.Groups[1].Value);
                    }
            }
            catch (Exception) { }
            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            var docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            foreach (var at in new[] { home, Path.Combine(home, "Desktop"), Path.Combine(home, "Downloads"), docs, Path.Combine(docs, "GitHub"), Path.Combine(home, @"source\repos"), @"C:\Source", @"C:\" })
                tried.Add(Path.Combine(at, "Gluesday"));
            foreach (var at in tried)
            {
                try
                {
                    if (File.Exists(Path.Combine(at, "start.ps1")) && In(at).Count > 0) return at;
                }
                catch (Exception) { }
            }
            return null;
        }
    }

    public class SetupForm : Form
    {
        readonly Options o;
        readonly float s; // the screen's scale: 1.5 at 150 %
        readonly TextBox where = new TextBox();
        readonly Button change = new Button();
        readonly CheckBox desktop = new CheckBox();
        readonly CheckBox cards = new CheckBox();
        readonly LinkLabel older = new LinkLabel();
        readonly ProgressBar bar = new ProgressBar();
        readonly Label status = new Label();
        readonly Button go = new Button();
        readonly Button close = new Button();
        bool busy, done;
        string cardsFrom;

        const int W = 500, Pad = 22;

        public SetupForm(Options options, float scale, string found)
        {
            o = options;
            s = scale;
            Text = "Gluesday Setup";
            Font = new Font("Segoe UI", 12f * s, GraphicsUnit.Pixel);
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(244, 236, 220);
            ForeColor = Color.FromArgb(43, 33, 25);
            try { Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); }
            catch (Exception) { }

            var title = Words("Gluesday " + Short(Payload.Version), Pad, 16, W - 2 * Pad, 34);
            title.Font = new Font("Segoe UI Semibold", 24f * s, GraphicsUnit.Pixel);
            Words("Cards that look cut out and glued by hand. Installed for you alone, no administrator needed.", Pad, 54, W - 2 * Pad, 36);

            Words("Where it goes", Pad, 100, 200, 18);
            Place(where, Pad, 121, W - 2 * Pad - 98, 24);
            where.Text = o.Dir;
            Btn(change, "Change…", W - Pad - 90, 120, 90, 27);
            change.Click += delegate
            {
                using (var d = new FolderBrowserDialog())
                {
                    d.Description = "Where shall Gluesday be installed?";
                    if (d.ShowDialog(this) != DialogResult.OK) return;
                    var at = Common.FullDir(d.SelectedPath);
                    where.Text = Installer.MayInstallInto(at) ? at : Path.Combine(at, "Gluesday");
                }
            };

            Place(desktop, Pad, 154, W - 2 * Pad, 22);
            desktop.Text = "Put a shortcut on the desktop";
            desktop.Checked = o.Desktop;

            Place(cards, Pad, 178, W - 2 * Pad, 22); // (Offer makes it two lines high when its words need them)
            Place(older, Pad, 178, W - 2 * Pad, 20);
            older.Text = "Bring cards from an older copy of Gluesday…";
            older.LinkColor = Color.FromArgb(150, 32, 38);
            older.LinkClicked += delegate
            {
                using (var d = new FolderBrowserDialog())
                {
                    d.Description = "Choose the older copy of Gluesday (the folder with start.bat), or its projects folder.";
                    d.ShowNewFolderButton = false;
                    if (d.ShowDialog(this) != DialogResult.OK) return;
                    if (Cards.In(d.SelectedPath).Count == 0) MessageBox.Show(this, "There are no cards in that folder.", Text);
                    else Offer(d.SelectedPath);
                }
            };
            Offer(found);

            var about = Words("Your cards are saved in " + Common.CardsDir + ". The AI part (cut a photo out by clicking it, make pictures) is an extra that this setup does not carry: see the README.", Pad, 224, W - 2 * Pad, 54);
            about.ForeColor = Color.FromArgb(107, 90, 72);

            Place(bar, Pad, 286, W - 2 * Pad, 12);
            bar.Visible = false;
            Place(status, Pad, 304, W - 2 * Pad - 250, 40);

            Btn(close, "Cancel", W - Pad - 90, 310, 90, 30);
            close.Click += delegate { Close(); };
            Btn(go, "Install", W - Pad - 90 - 8 - 140, 310, 140, 30);
            go.BackColor = Color.FromArgb(179, 38, 44);
            go.ForeColor = Color.White;
            go.FlatStyle = FlatStyle.Flat;
            go.FlatAppearance.BorderSize = 0;
            go.Click += delegate { Go(); };
            AcceptButton = go;
            CancelButton = close;
            ActiveControl = go; // (else the path starts selected from end to end)
            ClientSize = new Size(P(W), P(354));
        }

        static string Short(string v) { return Regex.Replace(v, @"^(\d+\.\d+)\.0$", "$1"); }

        int P(int at) { return (int)Math.Round(at * s); }

        void Place(Control c, int x, int y, int w, int h)
        {
            c.SetBounds(P(x), P(y), P(w), P(h));
            Controls.Add(c);
        }

        Label Words(string text, int x, int y, int w, int h)
        {
            var l = new Label { Text = text, UseMnemonic = false };
            Place(l, x, y, w, h);
            return l;
        }

        void Btn(Button b, string text, int x, int y, int w, int h)
        {
            b.Text = text;
            b.BackColor = Color.FromArgb(253, 248, 234);
            Place(b, x, y, w, h);
        }

        void Offer(string from)
        {
            cardsFrom = from;
            var n = from == null ? 0 : Cards.In(from).Count;
            cards.Visible = n > 0;
            older.Visible = n == 0;
            if (n == 0) return;
            cards.Checked = true;
            cards.Text = "Copy " + n + (n == 1 ? " card" : " cards") + " from " + from + " (the originals stay where they are)";
            cards.Height = P(TextRenderer.MeasureText(cards.Text, Font).Width > cards.Width - P(24) ? 38 : 22);
        }

        void Go()
        {
            if (done)
            {
                var psi = new ProcessStartInfo(Path.Combine(o.Dir, "Gluesday.exe"));
                psi.UseShellExecute = false;
                psi.WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                Process.Start(psi);
                Close();
                return;
            }
            try { o.Dir = Common.FullDir(where.Text); }
            catch (Exception) { MessageBox.Show(this, "That is not a folder.", Text); return; }
            o.Desktop = desktop.Checked;
            o.CardsFrom = cards.Visible && cards.Checked ? cardsFrom : null;
            busy = true;
            go.Enabled = close.Enabled = change.Enabled = where.Enabled = desktop.Enabled = cards.Enabled = older.Enabled = false;
            bar.Visible = true;
            var worker = new BackgroundWorker { WorkerReportsProgress = true };
            var installer = new Installer(o, delegate(int percent, string words) { worker.ReportProgress(percent, words); });
            worker.DoWork += delegate { installer.Run(); };
            worker.ProgressChanged += delegate(object sender, ProgressChangedEventArgs e)
            {
                bar.Value = e.ProgressPercentage;
                status.Text = (string)e.UserState;
            };
            worker.RunWorkerCompleted += delegate(object sender, RunWorkerCompletedEventArgs e)
            {
                busy = false;
                close.Enabled = true;
                close.Text = "Close";
                if (e.Error != null)
                {
                    Common.Log("setup.log", "failed: " + e.Error);
                    bar.Visible = false;
                    status.Text = "Not installed.";
                    go.Enabled = change.Enabled = where.Enabled = desktop.Enabled = cards.Enabled = older.Enabled = true;
                    MessageBox.Show(this, e.Error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
                done = true;
                go.Enabled = true;
                go.Text = "Start Gluesday";
                status.Text = "Installed." + (installer.CardsCopied > 0 ? " " + installer.CardsCopied + (installer.CardsCopied == 1 ? " card copied." : " cards copied.") : "");
                if (installer.Warning != null) MessageBox.Show(this, installer.Warning, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            };
            worker.RunWorkerAsync();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (busy) e.Cancel = true;
            base.OnFormClosing(e);
        }
    }

    public static class Setup
    {
        [STAThread]
        static int Main(string[] args)
        {
            var quiet = Common.Arg(args, "quiet") != null;
            try
            {
                var update = Common.Arg(args, "update") != null;
                var o = new Options();
                o.RegKey = Common.Arg(args, "regkey") ?? Common.UninstallKey;
                o.Dir = Common.Arg(args, "dir") ?? InstalledAt(o.RegKey)
                    ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\Gluesday");
                o.Dir = Common.FullDir(o.Dir);
                var before = Installed.Read(o.Dir);
                if (before != null)
                {
                    // what was chosen the last time stays
                    o.Desktop = before.Desktop;
                    o.ShortcutsAt = before.ShortcutsAt;
                    if (Common.Arg(args, "regkey") == null) o.RegKey = before.RegKey;
                }
                if (Common.Arg(args, "shortcuts") != null) o.ShortcutsAt = Common.FullDir(Common.Arg(args, "shortcuts"));
                if (Common.Arg(args, "nodesktop") != null) o.Desktop = false;
                o.CardsFrom = Common.Arg(args, "cards");

                bool only;
                using (var one = new Mutex(true, "Local\\Gluesday-setup", out only))
                {
                    if (!only)
                    {
                        if (!quiet) MessageBox.Show("Gluesday Setup is running already.", "Gluesday Setup");
                        return 3;
                    }
                    if (!quiet)
                    {
                        Application.EnableVisualStyles();
                        Application.SetCompatibleTextRenderingDefault(false);
                        // (it works there, but everything runs translated; and updates would stay with this kind)
                        if (Payload.Arch == "x64" && before == null && Installer.NativeArch() == "ARM64"
                            && MessageBox.Show("This computer has an ARM processor. Gluesday-Setup-arm64.exe is made for it and is quicker.\n\nInstall this one anyway?",
                                "Gluesday Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return 2;
                        float scale;
                        using (var g = Graphics.FromHwnd(IntPtr.Zero)) scale = g.DpiX / 96f;
                        Application.Run(new SetupForm(o, scale, o.CardsFrom ?? (before == null ? Cards.Find() : null)));
                        return 0;
                    }
                    var installer = new Installer(o, delegate { });
                    installer.Run();
                    if (installer.Warning != null) Common.Log("setup.log", installer.Warning);
                    // an update from the page: its helper was stopped, and the page waits for the new one
                    var noopen = Common.Arg(args, "noopen") != null || update;
                    if (Common.Arg(args, "nostart") == null)
                    {
                        var psi = new ProcessStartInfo(Path.Combine(o.Dir, "Gluesday.exe"), "/quiet" + (noopen ? " /noopen" : ""));
                        psi.UseShellExecute = false;
                        psi.WorkingDirectory = Common.LogDir;
                        Process.Start(psi);
                    }
                    return installer.Warning == null ? 0 : 4;
                }
            }
            catch (Exception e)
            {
                Common.Log("setup.log", "failed: " + e);
                if (!quiet) MessageBox.Show(e.Message, "Gluesday Setup", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 1;
            }
        }

        // where the row under Installed apps says it is
        static string InstalledAt(string regKey)
        {
            using (var key = Registry.CurrentUser.OpenSubKey(regKey))
            {
                var at = key == null ? null : key.GetValue("InstallLocation") as string;
                return at != null && File.Exists(Path.Combine(at, Common.Marker)) ? at : null;
            }
        }
    }
}
