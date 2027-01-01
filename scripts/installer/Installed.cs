// What the setup noted in the folder it made (gluesday-installed.json): read again by an update and by Remove.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

namespace Gluesday
{
    internal class Installed
    {
        public string Version = "";
        public string Arch = "x64";
        public string RegKey = Common.UninstallKey;
        public string ShortcutsAt = ""; // "": the person's own start menu and desktop
        public bool Desktop;
        public List<string> Shortcuts = new List<string>();

        public void Write(string dir)
        {
            var d = new Dictionary<string, object>
            {
                { "version", Version }, { "arch", Arch }, { "regKey", RegKey }, { "shortcutsAt", ShortcutsAt },
                { "desktop", Desktop }, { "shortcuts", Shortcuts },
            };
            File.WriteAllText(Path.Combine(dir, Common.Marker), new JavaScriptSerializer().Serialize(d), new UTF8Encoding(false));
        }

        public static Installed Read(string dir)
        {
            try
            {
                var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(Path.Combine(dir, Common.Marker), Encoding.UTF8));
                var i = new Installed();
                i.Version = (string)d["version"];
                i.Arch = (string)d["arch"];
                i.RegKey = (string)d["regKey"];
                i.ShortcutsAt = (string)d["shortcutsAt"];
                i.Desktop = (bool)d["desktop"];
                foreach (object s in (System.Collections.IEnumerable)d["shortcuts"]) i.Shortcuts.Add((string)s);
                return i;
            }
            catch (Exception) { return null; }
        }
    }
}
