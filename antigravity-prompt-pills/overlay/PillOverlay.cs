using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;

namespace AntigravityPromptPills
{
    internal static class Win32
    {
        public const int WS_EX_LAYERED = 0x00080000;
        public const int WS_EX_TRANSPARENT = 0x00000020;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int WS_EX_TOPMOST = 0x00000008;
        public const int WS_EX_NOACTIVATE = 0x08000000;
        public const int WS_POPUP = unchecked((int)0x80000000);
        public const int GWL_EXSTYLE = -20;
        public const uint GW_HWNDPREV = 3;
        public const int DWMWA_CLOAKED = 14;

        public const int WM_MOUSEACTIVATE = 0x0021;
        public const int MA_NOACTIVATE = 3;
        public const byte AC_SRC_OVER = 0x00;
        public const byte AC_SRC_ALPHA = 0x01;
        public const int ULW_ALPHA = 0x00000002;

        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_SHOWWINDOW = 0x0040;
        public const uint SWP_HIDEWINDOW = 0x0080;
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT
        {
            public int X;
            public int Y;
            public POINT(int x, int y) { X = x; Y = y; }
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct SIZE
        {
            public int cx;
            public int cy;
            public SIZE(int x, int y) { cx = x; cy = y; }
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        public struct BLENDFUNCTION
        {
            public byte BlendOp;
            public byte BlendFlags;
            public byte SourceConstantAlpha;
            public byte AlphaFormat;
        }

        [DllImport("user32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern bool UpdateLayeredWindow(
            IntPtr hwnd, IntPtr hdcDst, ref POINT pptDst, ref SIZE psize,
            IntPtr hdcSrc, ref POINT pptSrc, int crKey, ref BLENDFUNCTION pblend, int dwFlags);

        [DllImport("user32.dll", ExactSpelling = true)]
        public static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll", ExactSpelling = true)]
        public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("gdi32.dll", ExactSpelling = true)]
        public static extern IntPtr CreateCompatibleDC(IntPtr hDC);

        [DllImport("gdi32.dll", ExactSpelling = true)]
        public static extern bool DeleteDC(IntPtr hdc);

        [DllImport("gdi32.dll", ExactSpelling = true)]
        public static extern IntPtr SelectObject(IntPtr hDC, IntPtr hObject);

        [DllImport("gdi32.dll", ExactSpelling = true)]
        public static extern bool DeleteObject(IntPtr hObject);

        [DllImport("user32.dll")]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

        [DllImport("user32.dll")]
        public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("dwmapi.dll")]
        public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        public static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("user32.dll")]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [StructLayout(LayoutKind.Sequential)]
        public struct INPUT
        {
            public uint type;
            public INPUTUNION U;
        }

        [StructLayout(LayoutKind.Explicit)]
        public struct INPUTUNION
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        public const uint INPUT_KEYBOARD = 1;
        public const uint KEYEVENTF_KEYUP = 0x0002;
        public const ushort VK_CONTROL = 0x11;
        public const ushort VK_A = 0x41;
        public const ushort VK_V = 0x56;
        public const ushort VK_RETURN = 0x0D;

        [DllImport("user32.dll", SetLastError = true)]
        public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
    }

    internal sealed class HitRegion
    {
        public string Id;
        public int Index;
        public RectangleF Bounds;
        public string Tooltip;
    }

    internal sealed class SuggestionEntry
    {
        public string Text;
        public string Label;
    }

    internal sealed class SessionRecord
    {
        public string ConversationId;
        public string Title;
        public string FallbackTitle;
        public string Status; // "ready" | "running" | "idle" | "dismissed"
        public string BatchId;
        public long UpdatedAt;
        public List<SuggestionEntry> Items = new List<SuggestionEntry>();
    }

    internal sealed class PillOverlayForm : Form
    {
        private const string IdleDefaultLabel = "等待下一句建议";
        private const string RunningDefaultLabel = "回答结束后给出下一句建议";

        private readonly string _baseDir;
        private readonly string _sessionsPath;
        private readonly string _layoutPath;
        private readonly string _cmdPath;
        private readonly string _fillReqPath;
        private readonly string _ackPath;
        private DateTime _lastFillReqWrite = DateTime.MinValue;
        private string _lastHandledFillId = "";
        private readonly string _annotationsDir;
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();
        private static readonly Regex TitleRegex = new Regex(@"title:\s*""((?:[^""\\]|\\.)*)""", RegexOptions.Compiled);

        private readonly System.Windows.Forms.Timer _tickTimer;
        private DateTime _lastSessionsWrite = DateTime.MinValue;
        private DateTime _lastLayoutWrite = DateTime.MinValue;
        private DateTime _lastAnnotationsRefresh = DateTime.MinValue;
        private DateTime _lastAgySeen = DateTime.UtcNow;

        private readonly List<SessionRecord> _allSessions = new List<SessionRecord>();
        private readonly Dictionary<string, string> _pbtxtTitleCache = new Dictionary<string, string>();
        private readonly Dictionary<string, DateTime> _pbtxtMtimeCache = new Dictionary<string, DateTime>();

        // Active rendered state for the currently viewed session
        private string _activeConvId = "";
        private string _batchId = "";
        private bool _isIdleCapsule = true;
        private string _idleLabel = IdleDefaultLabel;
        private readonly List<SuggestionEntry> _items = new List<SuggestionEntry>();
        private int _activeIndex = 0;

        // "capsule" (DSH single floating capsule), "pills" (3 side-by-side capsules), "ball" (minimal orb)
        private string _formMode = "capsule";
        // When _pinned == true (default blue 📌): auto-locks onto live surface-composer top border!
        private bool _pinned = true;
        private bool _hasCustomOffset = false;
        private double _customRelX = 0.50;         // relative to composer card width (or window width)
        private double _customTopOffsetDip = 2.0;  // DIP offset from composer card's TOP border!

        // Live window + UIAutomation composer tracking
        private IntPtr _agyHwnd = IntPtr.Zero;
        private uint _agyPid = 0;
        private int _agyWidthPx = 1050;
        private float _scale = 1.0f;
        private string _win32ShortTitle = "";

        private readonly object _uiaLock = new object();
        private readonly AutoResetEvent _uiaWake = new AutoResetEvent(false);
        private volatile bool _shuttingDown = false;
        private volatile bool _uiaForceReacquire = true;
        private bool _hasComposerRect = false;
        private Rectangle _composerRect = Rectangle.Empty;
        private AutomationElement _cachedEditorEl = null;
        private string _fullDocTitle = "";

        private readonly List<HitRegion> _regions = new List<HitRegion>();
        private string _hoverId = null;
        private int _hoverIndex = -1;
        private bool _orbExpanded = false;

        private bool _dragging = false;
        private Point _dragStartScreen;
        private Point _dragWindowOrigin;
        private bool _dragMoved = false;

        private string _toastText = null;
        private DateTime _toastUntil = DateTime.MinValue;
        private bool _currentlyShown = false;
        private bool _needsRepaint = true;

        public PillOverlayForm(string baseDir)
        {
            _baseDir = baseDir;
            _sessionsPath = Path.Combine(baseDir, ".sessions-map.json");
            _layoutPath = Path.Combine(baseDir, ".overlay-layout.json");
            _cmdPath = Path.Combine(baseDir, ".overlay-cmd.json");
            _fillReqPath = Path.Combine(baseDir, ".overlay-fill.json");
            _ackPath = Path.Combine(baseDir, ".overlay-ack.json");
            _annotationsDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                ".gemini", "antigravity", "annotations");

            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            Width = 10;
            Height = 10;
            Location = new Point(-3000, -3000);

            ReloadLayoutIfChanged(true);
            ReloadSessionsIfChanged(true);

            Thread uiaThread = new Thread(ComposerTrackerLoop);
            uiaThread.IsBackground = true;
            uiaThread.Name = "AntigravityComposerTracker";
            uiaThread.Start();

            _tickTimer = new System.Windows.Forms.Timer();
            _tickTimer.Interval = 40;
            _tickTimer.Tick += OnTick;
            _tickTimer.Start();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            _shuttingDown = true;
            try { _uiaWake.Set(); } catch { }
            base.OnFormClosing(e);
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.Style = Win32.WS_POPUP;
                cp.ExStyle |= Win32.WS_EX_LAYERED | Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_TOPMOST | Win32.WS_EX_NOACTIVATE;
                return cp;
            }
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == Win32.WM_MOUSEACTIVATE)
            {
                m.Result = new IntPtr(Win32.MA_NOACTIVATE);
                return;
            }
            base.WndProc(ref m);
        }

        private int S(float dip) { return (int)Math.Round(dip * _scale); }
        private float SF(float dip) { return dip * _scale; }
        private int PillCenterFromBottomPx { get { return S(33f); } }

        // ─────────────── Background UIAutomation Tracker (0ms UI Thread Blocking!) ───────────────
        private void ComposerTrackerLoop()
        {
            IntPtr cachedHwnd = IntPtr.Zero;
            AutomationElement cachedComposer = null;
            AutomationElement cachedEditor = null;
            AutomationElement cachedDoc = null;
            DateTime lastDocRead = DateTime.MinValue;

            while (!_shuttingDown)
            {
                try
                {
                    IntPtr hwnd = _agyHwnd;
                    if (hwnd == IntPtr.Zero || !Win32.IsWindow(hwnd) || Win32.IsIconic(hwnd))
                    {
                        cachedHwnd = IntPtr.Zero;
                        cachedComposer = null;
                        cachedEditor = null;
                        cachedDoc = null;
                        _uiaWake.WaitOne(120);
                        continue;
                    }

                    if (hwnd != cachedHwnd || _uiaForceReacquire)
                    {
                        _uiaForceReacquire = false;
                        cachedHwnd = hwnd;
                        cachedComposer = null;
                        cachedEditor = null;
                        cachedDoc = null;
                    }

                    // 1. Fast cached read of surface-composer BoundingRectangle (~0.5ms!)
                    bool composerValid = false;
                    Rectangle foundRect = Rectangle.Empty;
                    if (cachedComposer != null)
                    {
                        try
                        {
                            if (!cachedComposer.Current.IsOffscreen)
                            {
                                System.Windows.Rect cr = cachedComposer.Current.BoundingRectangle;
                                if (!double.IsInfinity(cr.Width) && !double.IsNaN(cr.Width) &&
                                    cr.Width >= 240 && cr.Height >= 44 && cr.Height <= 850)
                                {
                                    foundRect = new Rectangle(
                                        (int)Math.Round(cr.Left),
                                        (int)Math.Round(cr.Top),
                                        (int)Math.Round(cr.Width),
                                        (int)Math.Round(cr.Height));
                                    composerValid = true;
                                }
                            }
                        }
                        catch
                        {
                            cachedComposer = null;
                            cachedEditor = null;
                        }
                    }

                    // 2. Re-acquire surface-composer & main Document when invalidated or tab changed
                    if (!composerValid || cachedDoc == null)
                    {
                        try
                        {
                            AutomationElement root = AutomationElement.FromHandle(hwnd);
                            if (root != null)
                            {
                                System.Windows.Rect rr = root.Current.BoundingRectangle;
                                if (!double.IsInfinity(rr.Width) && rr.Width > 300)
                                {
                                    AutomationElement foundDoc;
                                    AutomationElement comp = FindComposerAndDocReverse(root, rr.Bottom, 0, out foundDoc);
                                    if (foundDoc != null) cachedDoc = foundDoc;
                                    if (comp != null)
                                    {
                                        cachedComposer = comp;
                                        cachedEditor = null;
                                        System.Windows.Rect cr = comp.Current.BoundingRectangle;
                                        if (!double.IsInfinity(cr.Width) && cr.Width >= 240 && cr.Height >= 44)
                                        {
                                            foundRect = new Rectangle(
                                                (int)Math.Round(cr.Left),
                                                (int)Math.Round(cr.Top),
                                                (int)Math.Round(cr.Width),
                                                (int)Math.Round(cr.Height));
                                            composerValid = true;
                                        }
                                    }
                                }
                            }
                        }
                        catch { }
                    }

                    if (cachedComposer != null && cachedEditor == null)
                    {
                        try
                        {
                            PropertyCondition comboCond = new PropertyCondition(
                                AutomationElement.ControlTypeProperty, ControlType.ComboBox);
                            cachedEditor = cachedComposer.FindFirst(TreeScope.Descendants, comboCond);
                        }
                        catch { cachedEditor = null; }
                    }

                    // 3. Refresh full untruncated Document title periodically or on wake
                    string docName = null;
                    if (cachedDoc != null && (DateTime.UtcNow - lastDocRead).TotalMilliseconds >= 160)
                    {
                        lastDocRead = DateTime.UtcNow;
                        try
                        {
                            string nm = cachedDoc.Current.Name;
                            if (nm != null) docName = nm;
                        }
                        catch
                        {
                            cachedDoc = null;
                        }
                    }

                    lock (_uiaLock)
                    {
                        if (composerValid)
                        {
                            _hasComposerRect = true;
                            _composerRect = foundRect;
                        }
                        if (cachedEditor != null)
                        {
                            _cachedEditorEl = cachedEditor;
                        }
                        if (docName != null)
                        {
                            _fullDocTitle = docName;
                        }
                    }
                }
                catch { }

                _uiaWake.WaitOne(45);
            }
        }

        private static AutomationElement FindComposerAndDocReverse(
            AutomationElement el, double winBottom, int depth, out AutomationElement mainDoc)
        {
            mainDoc = null;
            if (depth > 44 || el == null) return null;

            System.Windows.Rect r;
            string cn;
            ControlType ct;
            try
            {
                r = el.Current.BoundingRectangle;
                if (double.IsInfinity(r.Width) || double.IsNaN(r.Width) || r.Width < 260)
                    return null;
                if (r.Bottom < winBottom - 200)
                    return null;
                ct = el.Current.ControlType;
                cn = el.Current.ClassName ?? "";
            }
            catch
            {
                return null;
            }

            if (ct == ControlType.Document && r.Height > 400)
            {
                mainDoc = el;
            }

            if (cn == "surface-composer" || cn.StartsWith("surface-composer ", StringComparison.Ordinal))
            {
                try
                {
                    if (!el.Current.IsOffscreen && r.Height >= 44 && r.Height <= 850)
                        return el;
                }
                catch { }
            }

            TreeWalker walker = TreeWalker.RawViewWalker;
            AutomationElement child = null;
            try { child = walker.GetLastChild(el); } catch { }
            while (child != null)
            {
                AutomationElement subDoc;
                AutomationElement hit = FindComposerAndDocReverse(child, winBottom, depth + 1, out subDoc);
                if (subDoc != null && mainDoc == null) mainDoc = subDoc;
                if (hit != null) return hit;
                try { child = walker.GetPreviousSibling(child); } catch { child = null; }
            }
            return null;
        }

        // ─────────────── Layout & Session Persistence ───────────────
        private void ReloadLayoutIfChanged(bool force)
        {
            try
            {
                if (!File.Exists(_layoutPath)) return;
                DateTime wt = File.GetLastWriteTimeUtc(_layoutPath);
                if (!force && wt == _lastLayoutWrite) return;
                _lastLayoutWrite = wt;

                var dict = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(_layoutPath, Encoding.UTF8));
                if (dict == null) return;
                if (dict.ContainsKey("form") && dict["form"] != null)
                {
                    string f = Convert.ToString(dict["form"]);
                    if ((f == "capsule" || f == "pills" || f == "ball") && f != _formMode)
                    {
                        _formMode = f;
                        _needsRepaint = true;
                    }
                }
                if (dict.ContainsKey("pinned") && dict["pinned"] is bool)
                {
                    bool nextPin = (bool)dict["pinned"];
                    if (nextPin != _pinned)
                    {
                        _pinned = nextPin;
                        _needsRepaint = true;
                    }
                }
                if (dict.ContainsKey("hasOffset") && dict["hasOffset"] is bool)
                {
                    _hasCustomOffset = (bool)dict["hasOffset"];
                    if (_hasCustomOffset)
                    {
                        if (dict.ContainsKey("relX")) _customRelX = Convert.ToDouble(dict["relX"]);
                        if (dict.ContainsKey("topOffsetDip")) _customTopOffsetDip = Convert.ToDouble(dict["topOffsetDip"]);
                    }
                }
            }
            catch { }
        }

        private void SaveLayoutPrefs()
        {
            try
            {
                var dict = new Dictionary<string, object>
                {
                    { "form", _formMode },
                    { "pinned", _pinned },
                    { "hasOffset", _hasCustomOffset },
                    { "relX", Math.Round(_customRelX, 4) },
                    { "topOffsetDip", Math.Round(_customTopOffsetDip, 1) }
                };
                WriteJsonAtomic(_layoutPath, dict);
                _lastLayoutWrite = File.GetLastWriteTimeUtc(_layoutPath);
            }
            catch { }
        }

        private void WriteJsonAtomic(string targetPath, object payload)
        {
            string tmp = targetPath + "." + Process.GetCurrentProcess().Id + ".tmp";
            File.WriteAllText(tmp, _json.Serialize(payload), Encoding.UTF8);
            if (File.Exists(targetPath)) File.Delete(targetPath);
            File.Move(tmp, targetPath);
        }

        private string ReadLiveAnnotationTitle(string convId)
        {
            if (string.IsNullOrEmpty(convId)) return "";
            try
            {
                string pbPath = Path.Combine(_annotationsDir, convId + ".pbtxt");
                if (!File.Exists(pbPath)) return "";
                DateTime wt = File.GetLastWriteTimeUtc(pbPath);
                DateTime cachedWt;
                if (_pbtxtMtimeCache.TryGetValue(convId, out cachedWt) && cachedWt == wt)
                {
                    string cachedTitle;
                    if (_pbtxtTitleCache.TryGetValue(convId, out cachedTitle))
                        return cachedTitle;
                }
                string raw = File.ReadAllText(pbPath, Encoding.UTF8);
                Match m = TitleRegex.Match(raw);
                string decoded = m.Success ? UnescapePbtxt(m.Groups[1].Value) : "";
                _pbtxtMtimeCache[convId] = wt;
                _pbtxtTitleCache[convId] = decoded;
                return decoded;
            }
            catch
            {
                return "";
            }
        }

        private static string UnescapePbtxt(string escaped)
        {
            if (string.IsNullOrEmpty(escaped)) return "";
            List<byte> bytes = new List<byte>(escaped.Length);
            for (int i = 0; i < escaped.Length; i++)
            {
                char ch = escaped[i];
                if (ch != '\\')
                {
                    byte[] utf = Encoding.UTF8.GetBytes(new char[] { ch });
                    bytes.AddRange(utf);
                    continue;
                }
                if (i + 1 >= escaped.Length) break;
                char nx = escaped[i + 1];
                if (nx >= '0' && nx <= '7')
                {
                    string oct = nx.ToString();
                    i++;
                    if (i + 1 < escaped.Length && escaped[i + 1] >= '0' && escaped[i + 1] <= '7')
                        oct += escaped[++i];
                    if (i + 1 < escaped.Length && escaped[i + 1] >= '0' && escaped[i + 1] <= '7')
                        oct += escaped[++i];
                    bytes.Add((byte)(Convert.ToInt32(oct, 8) & 0xFF));
                }
                else if (nx == 'n') { bytes.Add(10); i++; }
                else if (nx == 't') { bytes.Add(9); i++; }
                else
                {
                    byte[] utf = Encoding.UTF8.GetBytes(new char[] { nx });
                    bytes.AddRange(utf);
                    i++;
                }
            }
            return Encoding.UTF8.GetString(bytes.ToArray()).Trim();
        }

        private void ReloadSessionsIfChanged(bool force)
        {
            try
            {
                bool fileChanged = false;
                if (File.Exists(_sessionsPath))
                {
                    DateTime wt = File.GetLastWriteTimeUtc(_sessionsPath);
                    if (force || wt != _lastSessionsWrite)
                    {
                        _lastSessionsWrite = wt;
                        fileChanged = true;

                        string raw = File.ReadAllText(_sessionsPath, Encoding.UTF8);
                        var root = _json.Deserialize<Dictionary<string, object>>(raw);
                        _allSessions.Clear();
                        if (root != null && root.ContainsKey("sessions") && root["sessions"] is Dictionary<string, object>)
                        {
                            var map = (Dictionary<string, object>)root["sessions"];
                            foreach (var kv in map)
                            {
                                var d = kv.Value as Dictionary<string, object>;
                                if (d == null) continue;
                                var rec = new SessionRecord();
                                rec.ConversationId = kv.Key;
                                rec.Title = d.ContainsKey("title") ? Convert.ToString(d["title"]) : "";
                                rec.FallbackTitle = d.ContainsKey("fallbackTitle") ? Convert.ToString(d["fallbackTitle"]) : "";
                                rec.Status = d.ContainsKey("status") ? Convert.ToString(d["status"]) : "idle";
                                rec.BatchId = d.ContainsKey("batchId") ? Convert.ToString(d["batchId"]) : "";
                                if (d.ContainsKey("updatedAt") && d["updatedAt"] != null)
                                {
                                    try { rec.UpdatedAt = Convert.ToInt64(d["updatedAt"]); } catch { }
                                }
                                if (d.ContainsKey("items") && d["items"] is ArrayList)
                                {
                                    foreach (object elem in (ArrayList)d["items"])
                                    {
                                        var idict = elem as Dictionary<string, object>;
                                        if (idict != null)
                                        {
                                            string t = idict.ContainsKey("text") ? Convert.ToString(idict["text"]) : "";
                                            string l = idict.ContainsKey("label") ? Convert.ToString(idict["label"]) : t;
                                            if (!string.IsNullOrWhiteSpace(t))
                                            {
                                                rec.Items.Add(new SuggestionEntry
                                                {
                                                    Text = t.Trim(),
                                                    Label = string.IsNullOrWhiteSpace(l) ? t.Trim() : l.Trim()
                                                });
                                            }
                                        }
                                    }
                                }
                                _allSessions.Add(rec);
                            }
                            _allSessions.Sort(delegate(SessionRecord a, SessionRecord b)
                            {
                                return b.UpdatedAt.CompareTo(a.UpdatedAt);
                            });
                        }
                    }
                }

                // Periodically refresh live pbtxt titles (e.g. after zh-session-title renames a new session!)
                if (fileChanged || (DateTime.UtcNow - _lastAnnotationsRefresh).TotalMilliseconds > 1200)
                {
                    _lastAnnotationsRefresh = DateTime.UtcNow;
                    for (int i = 0; i < _allSessions.Count; i++)
                    {
                        string liveT = ReadLiveAnnotationTitle(_allSessions[i].ConversationId);
                        if (!string.IsNullOrEmpty(liveT))
                            _allSessions[i].Title = liveT;
                    }
                }
            }
            catch { }
        }

        private static string StripTrailingEllipsis(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            if (s.EndsWith("...", StringComparison.Ordinal))
                return s.Substring(0, s.Length - 3);
            if (s.EndsWith("…", StringComparison.Ordinal))
                return s.Substring(0, s.Length - 1);
            return s;
        }

        private SessionRecord MatchSessionForActiveWindow(string fullDocTitle, string shortWinTitle)
        {
            // Determine best title string representing the currently open tab in Antigravity
            string shortClean = StripTrailingEllipsis(shortWinTitle ?? "").Trim();
            string source = !string.IsNullOrEmpty(fullDocTitle) ? fullDocTitle.Trim() : (shortWinTitle ?? "").Trim();
            // If GetWindowText JUST changed on this 40ms frame before UIA refreshed fullDocTitle, use shortWinTitle!
            if (!string.IsNullOrEmpty(shortClean) && !string.IsNullOrEmpty(fullDocTitle) &&
                !fullDocTitle.StartsWith(shortClean, StringComparison.Ordinal))
            {
                source = shortWinTitle.Trim();
            }

            if (string.IsNullOrEmpty(source))
                return null;

            // "+ 新建对话" / Home screen has window title "Antigravity" or "<workspace> - Antigravity"
            if (string.Equals(source, "Antigravity", StringComparison.OrdinalIgnoreCase))
                return null;

            bool isTruncated = source.EndsWith("...", StringComparison.Ordinal) || source.EndsWith("…", StringComparison.Ordinal);
            string prefix = StripTrailingEllipsis(source);

            for (int i = 0; i < _allSessions.Count; i++)
            {
                SessionRecord s = _allSessions[i];
                if (!string.IsNullOrEmpty(s.Title))
                {
                    string expectedHead = s.Title + " - ";
                    if (source.StartsWith(expectedHead, StringComparison.Ordinal) ||
                        string.Equals(source, s.Title, StringComparison.Ordinal))
                    {
                        return s;
                    }
                    if (isTruncated && prefix.Length >= 5 && expectedHead.StartsWith(prefix, StringComparison.Ordinal))
                    {
                        return s;
                    }
                }
                else if (!string.IsNullOrEmpty(s.FallbackTitle))
                {
                    string fb = s.FallbackTitle.Length > 14 ? s.FallbackTitle.Substring(0, 14) : s.FallbackTitle;
                    if (fb.Length >= 3 && source.StartsWith(fb, StringComparison.Ordinal))
                    {
                        return s;
                    }
                }
            }
            return null;
        }

        private void SyncActiveViewFromMatchedSession(SessionRecord matched)
        {
            string nextConvId = matched != null ? matched.ConversationId : "";
            bool nextIsIdle;
            string nextIdleLabel = IdleDefaultLabel;
            string nextBatchId = "";
            List<SuggestionEntry> nextItems = new List<SuggestionEntry>();

            if (matched == null)
            {
                // "+ 新建对话" or session without suggestions yet -> exact DSH default "等待下一句建议"!
                nextIsIdle = true;
                nextIdleLabel = IdleDefaultLabel;
            }
            else if (matched.Status == "running")
            {
                nextIsIdle = true;
                nextIdleLabel = RunningDefaultLabel;
            }
            else if (matched.Status == "ready" && matched.Items.Count > 0)
            {
                nextIsIdle = false;
                nextBatchId = matched.BatchId ?? "";
                nextItems.AddRange(matched.Items);
            }
            else
            {
                nextIsIdle = true;
                nextIdleLabel = IdleDefaultLabel;
            }

            bool changed = (nextConvId != _activeConvId) ||
                           (nextIsIdle != _isIdleCapsule) ||
                           (nextIdleLabel != _idleLabel) ||
                           (nextBatchId != _batchId) ||
                           (nextItems.Count != _items.Count);

            if (!changed)
            {
                for (int i = 0; i < nextItems.Count; i++)
                {
                    if (nextItems[i].Text != _items[i].Text || nextItems[i].Label != _items[i].Label)
                    {
                        changed = true;
                        break;
                    }
                }
            }

            if (changed)
            {
                if (nextBatchId != _batchId || nextConvId != _activeConvId)
                {
                    _activeIndex = 0;
                    _orbExpanded = false;
                }
                _activeConvId = nextConvId;
                _isIdleCapsule = nextIsIdle;
                _idleLabel = nextIdleLabel;
                _batchId = nextBatchId;
                _items.Clear();
                _items.AddRange(nextItems);
                _needsRepaint = true;
            }
        }

        private IntPtr FindAntigravityWindow(out bool anyProcessAlive, out uint matchedPid)
        {
            anyProcessAlive = false;
            matchedPid = 0;
            try
            {
                Process[] procs = Process.GetProcessesByName("Antigravity");
                if (procs != null && procs.Length > 0)
                {
                    anyProcessAlive = true;
                    IntPtr fg = Win32.GetForegroundWindow();
                    if (fg != IntPtr.Zero)
                    {
                        uint fgPid;
                        Win32.GetWindowThreadProcessId(fg, out fgPid);
                        for (int i = 0; i < procs.Length; i++)
                        {
                            if ((uint)procs[i].Id == fgPid && Win32.IsWindowVisible(fg))
                            {
                                matchedPid = fgPid;
                                return fg;
                            }
                        }
                    }
                    for (int i = 0; i < procs.Length; i++)
                    {
                        IntPtr mh = procs[i].MainWindowHandle;
                        if (mh != IntPtr.Zero && Win32.IsWindowVisible(mh))
                        {
                            matchedPid = (uint)procs[i].Id;
                            return mh;
                        }
                    }
                }
            }
            catch { }
            return IntPtr.Zero;
        }

        private bool IsAnchorCoveredByOtherWindow(Rectangle pillScreenRect)
        {
            if (_agyHwnd == IntPtr.Zero) return true;
            IntPtr cur = Win32.GetWindow(_agyHwnd, Win32.GW_HWNDPREV);
            int guard = 0;
            while (cur != IntPtr.Zero && guard < 120)
            {
                guard++;
                if (cur != Handle && Win32.IsWindowVisible(cur) && !Win32.IsIconic(cur))
                {
                    uint pid;
                    Win32.GetWindowThreadProcessId(cur, out pid);
                    if (pid != _agyPid)
                    {
                        int ex = Win32.GetWindowLong(cur, Win32.GWL_EXSTYLE);
                        if ((ex & (Win32.WS_EX_TRANSPARENT | Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_NOACTIVATE)) == 0)
                        {
                            int cloaked = 0;
                            try { Win32.DwmGetWindowAttribute(cur, Win32.DWMWA_CLOAKED, out cloaked, 4); }
                            catch { cloaked = 0; }
                            if (cloaked == 0)
                            {
                                Win32.RECT wr;
                                if (Win32.GetWindowRect(cur, out wr))
                                {
                                    int ww = wr.Right - wr.Left;
                                    int wh = wr.Bottom - wr.Top;
                                    if (ww >= 280 && wh >= 180)
                                    {
                                        Rectangle other = Rectangle.FromLTRB(wr.Left, wr.Top, wr.Right, wr.Bottom);
                                        if (other.IntersectsWith(pillScreenRect))
                                            return true;
                                    }
                                }
                            }
                        }
                    }
                }
                cur = Win32.GetWindow(cur, Win32.GW_HWNDPREV);
            }
            return false;
        }

        private void OnTick(object sender, EventArgs e)
        {
            ReloadLayoutIfChanged(false);
            ReloadSessionsIfChanged(false);
            CheckIncomingFillRequest();

            if (_toastText != null && DateTime.UtcNow > _toastUntil)
            {
                _toastText = null;
                _needsRepaint = true;
            }

            bool alive;
            uint matchedPid;
            IntPtr agy = FindAntigravityWindow(out alive, out matchedPid);
            if (alive)
            {
                _lastAgySeen = DateTime.UtcNow;
            }
            else if ((DateTime.UtcNow - _lastAgySeen).TotalSeconds > 20)
            {
                Application.Exit();
                return;
            }

            if (agy == IntPtr.Zero || Win32.IsIconic(agy))
            {
                SetOverlayVisible(false);
                return;
            }

            _agyHwnd = agy;
            _agyPid = matchedPid;

            // Instant 0.005ms Win32 title check: detects session switches & "+ 新建对话" on the very first frame!
            StringBuilder sb = new StringBuilder(512);
            Win32.GetWindowText(agy, sb, 512);
            string curWinTitle = sb.ToString();
            if (curWinTitle != _win32ShortTitle)
            {
                _win32ShortTitle = curWinTitle;
                _uiaForceReacquire = true;
                try { _uiaWake.Set(); } catch { }
            }

            string docTitleSnap;
            bool hasCompSnap;
            Rectangle compSnap;
            lock (_uiaLock)
            {
                docTitleSnap = _fullDocTitle;
                hasCompSnap = _hasComposerRect;
                compSnap = _composerRect;
            }

            SessionRecord matched = MatchSessionForActiveWindow(docTitleSnap, _win32ShortTitle);
            SyncActiveViewFromMatchedSession(matched);

            IntPtr fg = Win32.GetForegroundWindow();
            bool isForeground = (fg == agy || fg == Handle);
            if (!isForeground && fg != IntPtr.Zero)
            {
                uint fgPid;
                Win32.GetWindowThreadProcessId(fg, out fgPid);
                if (fgPid == matchedPid)
                {
                    isForeground = true;
                }
                else
                {
                    try
                    {
                        using (Process p = Process.GetProcessById((int)fgPid))
                        {
                            if (string.Equals(p.ProcessName, "Antigravity", StringComparison.OrdinalIgnoreCase))
                                isForeground = true;
                        }
                    }
                    catch { }
                }
            }

            if (!isForeground && !_dragging)
            {
                int checkW = Math.Max(Width, 240);
                int checkH = Math.Max(Height, 80);
                Point anchorPt = ComputeTargetLocation(checkW, checkH, hasCompSnap, compSnap);
                Rectangle visualPillRect = new Rectangle(
                    anchorPt.X + S(14f),
                    anchorPt.Y + S(42f),
                    Math.Max(60, checkW - S(28f)),
                    S(38f));
                if (IsAnchorCoveredByOtherWindow(visualPillRect))
                {
                    SetOverlayVisible(false);
                    return;
                }
            }

            uint dpi = Win32.GetDpiForWindow(agy);
            float nextScale = dpi > 0 ? dpi / 96.0f : 1.0f;
            if (Math.Abs(nextScale - _scale) > 0.01f)
            {
                _scale = nextScale;
                _needsRepaint = true;
            }

            int availReferenceW = hasCompSnap && compSnap.Width > 260 ? compSnap.Width : 0;
            if (availReferenceW == 0)
            {
                Win32.RECT agyRect;
                if (Win32.GetWindowRect(agy, out agyRect))
                    availReferenceW = agyRect.Right - agyRect.Left;
            }
            if (availReferenceW > 240 && Math.Abs(availReferenceW - _agyWidthPx) > S(20))
            {
                _agyWidthPx = availReferenceW;
                _needsRepaint = true;
            }

            if (_needsRepaint)
            {
                _needsRepaint = false;
                RenderAndUploadBitmap();
            }
            else if (!_dragging)
            {
                PositionRelativeToComposer(hasCompSnap, compSnap);
            }

            SetOverlayVisible(true);
        }

        private void SetOverlayVisible(bool show)
        {
            if (_currentlyShown == show) return;
            _currentlyShown = show;
            if (show)
            {
                Win32.SetWindowPos(Handle, Win32.HWND_TOPMOST, 0, 0, 0, 0,
                    Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE | Win32.SWP_SHOWWINDOW);
            }
            else
            {
                Win32.SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0,
                    Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE | Win32.SWP_HIDEWINDOW);
            }
        }

        private Point ComputeTargetLocation(int bmpWidth, int bmpHeight, bool hasComp, Rectangle comp)
        {
            if (_agyHwnd == IntPtr.Zero || !Win32.IsWindow(_agyHwnd))
                return Location;

            Win32.RECT r;
            if (!Win32.GetWindowRect(_agyHwnd, out r))
                return Location;

            int agyW = r.Right - r.Left;
            int agyH = r.Bottom - r.Top;
            if (agyW < 200 || agyH < 200)
                return Location;

            int cx;
            int cy;

            if (hasComp && comp.Width >= 240)
            {
                // Always anchor directly to live surface-composer TOP BORDER (rises/falls automatically with images & multi-line input!)
                double relX = _hasCustomOffset ? _customRelX : 0.50;
                double topOffsetDip = _hasCustomOffset ? _customTopOffsetDip : 2.0;

                cx = comp.Left + (int)Math.Round(comp.Width * relX);
                cy = comp.Top + (int)Math.Round(topOffsetDip * _scale);
            }
            else
            {
                cx = r.Left + (int)Math.Round(agyW * 0.56);
                cy = r.Bottom - S(138f);
            }

            int pillCenterYInBitmap = bmpHeight - PillCenterFromBottomPx;
            int targetX = cx - bmpWidth / 2;
            int targetY = cy - pillCenterYInBitmap;

            Rectangle screen = Screen.FromHandle(_agyHwnd).WorkingArea;
            targetX = Math.Max(screen.Left + 4, Math.Min(targetX, screen.Right - bmpWidth - 4));
            targetY = Math.Max(screen.Top + 4, Math.Min(targetY, screen.Bottom - bmpHeight - 4));
            return new Point(targetX, targetY);
        }

        private void PositionRelativeToComposer(bool hasComp, Rectangle comp)
        {
            Point target = ComputeTargetLocation(Width, Height, hasComp, comp);
            if (Math.Abs(Left - target.X) > 1 || Math.Abs(Top - target.Y) > 1)
            {
                Location = target;
            }
        }

        // ─────────────── Vector Drawing (Exact 1:1 DSH Aesthetics) ───────────────
        private static GraphicsPath PillPath(RectangleF rect, float radius)
        {
            float d = Math.Min(radius * 2f, Math.Min(rect.Width, rect.Height));
            GraphicsPath path = new GraphicsPath();
            if (d <= 0.5f)
            {
                path.AddRectangle(rect);
                return path;
            }
            path.AddArc(rect.X, rect.Y, d, d, 180, 90);
            path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
            path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
            path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        private void DrawSoftPillShadow(Graphics g, RectangleF pillRect, float radius)
        {
            int[] alphas = { 4, 7, 11, 16, 21 };
            float[] spreads = { 8.5f, 6.2f, 4.2f, 2.3f, 1.0f };
            float[] yOffsets = { 4.2f, 3.2f, 2.2f, 1.4f, 0.7f };
            for (int i = 0; i < alphas.Length; i++)
            {
                float sp = SF(spreads[i]);
                float yo = SF(yOffsets[i]);
                RectangleF sr = new RectangleF(
                    pillRect.X - sp,
                    pillRect.Y - sp * 0.55f + yo,
                    pillRect.Width + sp * 2f,
                    pillRect.Height + sp * 1.35f);
                using (GraphicsPath path = PillPath(sr, radius + sp))
                using (SolidBrush br = new SolidBrush(Color.FromArgb(alphas[i], 15, 23, 42)))
                {
                    g.FillPath(br, path);
                }
            }
        }

        private void DrawSparkle(Graphics g, PointF center, float r, Color color)
        {
            PointF[] pts = new PointF[8];
            float inner = r * 0.27f;
            for (int i = 0; i < 8; i++)
            {
                double ang = -Math.PI / 2.0 + i * Math.PI / 4.0;
                float rad = (i % 2 == 0) ? r : inner;
                pts[i] = new PointF(
                    center.X + (float)(Math.Cos(ang) * rad),
                    center.Y + (float)(Math.Sin(ang) * rad));
            }
            using (GraphicsPath path = new GraphicsPath())
            using (SolidBrush br = new SolidBrush(color))
            {
                path.AddClosedCurve(pts, 0.16f);
                g.FillPath(br, path);
            }
        }

        private void DrawGripDots(Graphics g, RectangleF area, bool hovered)
        {
            Color c = hovered ? Color.FromArgb(235, 71, 85, 105) : Color.FromArgb(175, 148, 163, 184);
            float dotR = SF(1.3f);
            float cx1 = area.X + area.Width * 0.36f;
            float cx2 = area.X + area.Width * 0.68f;
            float cyMid = area.Y + area.Height / 2f;
            float dy = SF(4.2f);
            float[] rows = new float[] { cyMid - dy, cyMid, cyMid + dy };
            using (SolidBrush br = new SolidBrush(c))
            {
                for (int i = 0; i < rows.Length; i++)
                {
                    float cy = rows[i];
                    g.FillEllipse(br, cx1 - dotR, cy - dotR, dotR * 2f, dotR * 2f);
                    g.FillEllipse(br, cx2 - dotR, cy - dotR, dotR * 2f, dotR * 2f);
                }
            }
        }

        private void DrawUpArrow(Graphics g, PointF center, float size, Color color)
        {
            using (Pen pen = new Pen(color, SF(1.75f)))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                pen.LineJoin = LineJoin.Round;
                float top = center.Y - size * 0.48f;
                float bot = center.Y + size * 0.50f;
                float wing = size * 0.40f;
                g.DrawLine(pen, center.X, bot, center.X, top);
                g.DrawLines(pen, new PointF[]
                {
                    new PointF(center.X - wing, top + wing),
                    new PointF(center.X, top),
                    new PointF(center.X + wing, top + wing)
                });
            }
        }

        private void DrawRefreshIcon(Graphics g, PointF center, float r, Color color)
        {
            using (Pen pen = new Pen(color, SF(1.55f)))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                pen.LineJoin = LineJoin.Round;
                RectangleF arcRect = new RectangleF(center.X - r, center.Y - r, r * 2f, r * 2f);
                float startDeg = 38f;
                float sweepDeg = 285f;
                g.DrawArc(pen, arcRect, startDeg, sweepDeg);

                double endRad = (startDeg + sweepDeg) * Math.PI / 180.0;
                PointF tip = new PointF(
                    center.X + (float)(Math.Cos(endRad) * r),
                    center.Y + (float)(Math.Sin(endRad) * r));
                float tx = -(float)Math.Sin(endRad);
                float ty = (float)Math.Cos(endRad);
                float nx = -ty;
                float ny = tx;
                float aLen = SF(3.1f);
                float aWid = SF(2.3f);
                PointF w1 = new PointF(tip.X - tx * aLen + nx * aWid, tip.Y - ty * aLen + ny * aWid);
                PointF w2 = new PointF(tip.X - tx * aLen - nx * aWid, tip.Y - ty * aLen - ny * aWid);
                g.DrawLines(pen, new PointF[] { w1, tip, w2 });
            }
        }

        private void DrawPinIcon(Graphics g, PointF center, Color color, bool pinned)
        {
            GraphicsState gs = g.Save();
            g.TranslateTransform(center.X, center.Y);
            if (!pinned)
            {
                g.RotateTransform(34f);
            }

            PointF[] body = new PointF[]
            {
                new PointF(-SF(1.9f), -SF(4.4f)),
                new PointF(SF(1.9f), -SF(4.4f)),
                new PointF(SF(2.2f), -SF(1.2f)),
                new PointF(SF(3.7f), SF(0.8f)),
                new PointF(-SF(3.7f), SF(0.8f)),
                new PointF(-SF(2.2f), -SF(1.2f))
            };

            using (Pen pen = new Pen(color, SF(1.42f)))
            using (SolidBrush br = new SolidBrush(color))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                pen.LineJoin = LineJoin.Round;

                if (pinned)
                {
                    g.FillPolygon(br, body);
                }
                g.DrawPolygon(pen, body);
                g.DrawLine(pen, -SF(2.9f), -SF(4.4f), SF(2.9f), -SF(4.4f));
                g.DrawLine(pen, 0f, SF(0.9f), 0f, SF(5.2f));
            }
            g.Restore(gs);
        }

        private void DrawShapeToggleIcon(Graphics g, PointF center, Color color)
        {
            float w = SF(12.2f);
            float h = SF(7.8f);
            RectangleF r = new RectangleF(center.X - w / 2f, center.Y - h / 2f, w, h);
            using (GraphicsPath path = PillPath(r, h / 2f))
            using (Pen pen = new Pen(color, SF(1.4f)))
            using (SolidBrush br = new SolidBrush(color))
            {
                g.DrawPath(pen, path);
                float dr = SF(1.3f);
                if (_formMode == "pills")
                {
                    g.FillEllipse(br, center.X - SF(2.4f) - dr, center.Y - dr, dr * 2f, dr * 2f);
                    g.FillEllipse(br, center.X + SF(2.4f) - dr, center.Y - dr, dr * 2f, dr * 2f);
                }
                else
                {
                    g.FillEllipse(br, r.X + SF(2.7f), center.Y - dr, dr * 2f, dr * 2f);
                }
            }
        }

        private void DrawCloseIcon(Graphics g, PointF center, float half, Color color)
        {
            using (Pen pen = new Pen(color, SF(1.55f)))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                g.DrawLine(pen, center.X - half, center.Y - half, center.X + half, center.Y + half);
                g.DrawLine(pen, center.X + half, center.Y - half, center.X - half, center.Y + half);
            }
        }

        private void DrawPinButton(Graphics g, RectangleF pinBtnR, Color accentBlue, Color softBlueBg, Color textPrimary, Color iconMuted)
        {
            bool hvPin = (_hoverId == "pin");
            if (_pinned)
            {
                Color bg = hvPin ? Color.FromArgb(255, 219, 231, 255) : softBlueBg;
                using (GraphicsPath p = PillPath(pinBtnR, SF(8.5f)))
                using (SolidBrush b = new SolidBrush(bg))
                {
                    g.FillPath(b, p);
                }
                DrawPinIcon(g, CenterOf(pinBtnR), accentBlue, true);
            }
            else
            {
                DrawIconBtnHover(g, pinBtnR, hvPin, false);
                DrawPinIcon(g, CenterOf(pinBtnR), hvPin ? textPrimary : iconMuted, false);
            }
            _regions.Add(new HitRegion
            {
                Id = "pin",
                Index = 0,
                Bounds = pinBtnR,
                Tooltip = _pinned
                    ? "已锁死追踪聊天框上沿（聊天框变高自动跟随 · 点击解锁）"
                    : "点击锁回聊天框上沿并实时跟随高度变化"
            });
        }

        private void RenderAndUploadBitmap()
        {
            _regions.Clear();
            int safeIdx = _items.Count > 0 ? Math.Max(0, Math.Min(_activeIndex, _items.Count - 1)) : 0;

            using (Font fontMain = new Font("Microsoft YaHei UI", 13.0f * _scale, FontStyle.Regular, GraphicsUnit.Pixel))
            using (Font fontSmall = new Font("Microsoft YaHei UI", 11.2f * _scale, FontStyle.Regular, GraphicsUnit.Pixel))
            using (Font fontIdx = new Font("Segoe UI", 11.2f * _scale, FontStyle.Bold, GraphicsUnit.Pixel))
            using (Bitmap measureBmp = new Bitmap(1, 1, PixelFormat.Format32bppArgb))
            using (Graphics mg = Graphics.FromImage(measureBmp))
            {
                mg.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                StringFormat sfLeftCenter = new StringFormat(StringFormat.GenericTypographic);
                sfLeftCenter.Alignment = StringAlignment.Near;
                sfLeftCenter.LineAlignment = StringAlignment.Center;
                sfLeftCenter.Trimming = StringTrimming.EllipsisCharacter;
                sfLeftCenter.FormatFlags = StringFormatFlags.NoWrap;

                StringFormat sfCenter = new StringFormat();
                sfCenter.Alignment = StringAlignment.Center;
                sfCenter.LineAlignment = StringAlignment.Center;
                sfCenter.FormatFlags = StringFormatFlags.NoWrap;

                float padShadow = SF(14f);
                float tooltipReserveTop = SF(42f);
                float pillH = SF(38f);
                int canvasH = (int)Math.Ceiling(tooltipReserveTop + pillH + padShadow);

                Color accentBlue = Color.FromArgb(255, 59, 102, 245);    // #3B66F5
                Color softBlueBg = Color.FromArgb(255, 235, 241, 255);   // #EBF1FF
                Color textPrimary = Color.FromArgb(255, 30, 41, 59);     // #1E293B
                Color iconMuted = Color.FromArgb(255, 100, 116, 139);    // #64748B
                Color borderRest = Color.FromArgb(195, 226, 232, 240);   // #E2E8F0
                Color borderHover = Color.FromArgb(220, 125, 156, 255);

                // Mode 3: Minimal Floating Orb ("ball")
                if (_formMode == "ball" && !_orbExpanded)
                {
                    int orbW = (int)Math.Ceiling(pillH + padShadow * 2f);
                    using (Bitmap bmp = new Bitmap(orbW, canvasH, PixelFormat.Format32bppArgb))
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        SetupGraphics(g);
                        RectangleF orbRect = new RectangleF(padShadow, tooltipReserveTop, pillH, pillH);
                        DrawSoftPillShadow(g, orbRect, pillH / 2f);
                        using (GraphicsPath path = PillPath(orbRect, pillH / 2f))
                        using (SolidBrush fill = new SolidBrush(Color.FromArgb(254, 255, 255, 255)))
                        using (Pen border = new Pen(_hoverId == "orb-expand" ? borderHover : borderRest, SF(1.1f)))
                        {
                            g.FillPath(fill, path);
                            g.DrawPath(border, path);
                        }
                        RectangleF badgeRect = new RectangleF(orbRect.X + SF(6f), orbRect.Y + SF(6f), orbRect.Width - SF(12f), orbRect.Height - SF(12f));
                        using (GraphicsPath bp = PillPath(badgeRect, badgeRect.Height / 2f))
                        using (SolidBrush bb = new SolidBrush(softBlueBg))
                        {
                            g.FillPath(bb, bp);
                        }
                        DrawSparkle(g, CenterOf(orbRect), SF(6.4f), accentBlue);
                        _regions.Add(new HitRegion
                        {
                            Id = "orb-expand",
                            Index = safeIdx,
                            Bounds = orbRect,
                            Tooltip = _isIdleCapsule ? _idleLabel : ("点击展开追问药丸 (" + _items.Count + " 条)")
                        });
                        DrawTooltipOrToast(g, fontSmall, orbW, tooltipReserveTop);
                        UploadBitmap(bmp);
                    }
                    return;
                }

                // Exact DSH Default Idle / Waiting Capsule (media_1798015199501_c860a162.png):
                // [ ⋮⋮ | ✦ | 等待下一句建议 (or 回答结束后给出下一句建议) | | | ⊶ | 📌 ]
                if (_isIdleCapsule || _items.Count == 0)
                {
                    SizeF wts = mg.MeasureString(_idleLabel, fontMain, 1600, sfLeftCenter);
                    float wTw = Math.Min(SF(340f), wts.Width + SF(4f));
                    float gripW = SF(18f);
                    float badgeSz = SF(24f);
                    float waitToolsW = SF(25f) + SF(25f) + SF(6f); // ⊶ + 📌
                    float waitPillW = SF(5f) + gripW + badgeSz + SF(8f) + wTw + SF(10f) + waitToolsW;
                    int waitCW = (int)Math.Ceiling(Math.Max(waitPillW + padShadow * 2f, SF(240f)));

                    using (Bitmap bmp = new Bitmap(waitCW, canvasH, PixelFormat.Format32bppArgb))
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        SetupGraphics(g);
                        float waitPillX = (waitCW - waitPillW) / 2f;
                        float waitTopY = tooltipReserveTop;
                        RectangleF pr = new RectangleF(waitPillX, waitTopY, waitPillW, pillH);

                        DrawSoftPillShadow(g, pr, pillH / 2f);
                        using (GraphicsPath path = PillPath(pr, pillH / 2f))
                        using (SolidBrush fill = new SolidBrush(Color.FromArgb(254, 255, 255, 255)))
                        using (Pen border = new Pen(borderRest, SF(1.05f)))
                        {
                            g.FillPath(fill, path);
                            g.DrawPath(border, path);
                        }

                        float x = pr.X + SF(4f);
                        RectangleF gripR = new RectangleF(x, pr.Y, gripW, pillH);
                        DrawGripDots(g, gripR, _hoverId == "grip");
                        _regions.Add(new HitRegion { Id = "grip", Index = 0, Bounds = gripR, Tooltip = "按住自由拖动 · 双击锁回聊天框上沿" });
                        x += gripW;

                        RectangleF badgeR = new RectangleF(x, pr.Y + (pillH - badgeSz) / 2f, badgeSz, badgeSz);
                        using (GraphicsPath bp = PillPath(badgeR, SF(7.5f)))
                        using (SolidBrush bb = new SolidBrush(softBlueBg))
                        {
                            g.FillPath(bb, bp);
                        }
                        DrawSparkle(g, CenterOf(badgeR), SF(5.6f), accentBlue);
                        x += badgeSz + SF(8f);

                        RectangleF textR = new RectangleF(x, pr.Y, wTw, pillH);
                        using (SolidBrush tb = new SolidBrush(textPrimary))
                        {
                            g.DrawString(_idleLabel, fontMain, tb, textR, sfLeftCenter);
                        }
                        x += wTw + SF(6f);

                        using (Pen sepPen = new Pen(Color.FromArgb(255, 226, 232, 240), SF(1f)))
                        {
                            g.DrawLine(sepPen, x, pr.Y + SF(11f), x, pr.Bottom - SF(11f));
                        }
                        x += SF(4f);

                        RectangleF shapeR = new RectangleF(x, pr.Y + (pillH - SF(24f)) / 2f, SF(24f), SF(24f));
                        DrawIconBtnHover(g, shapeR, _hoverId == "shape", false);
                        DrawShapeToggleIcon(g, CenterOf(shapeR), _hoverId == "shape" ? textPrimary : iconMuted);
                        _regions.Add(new HitRegion { Id = "shape", Index = 0, Bounds = shapeR, Tooltip = "切换形态：三颗并排 / 极简圆球 / 单颗胶囊" });
                        x += SF(25f);

                        RectangleF pinR = new RectangleF(x, pr.Y + (pillH - SF(24f)) / 2f, SF(24f), SF(24f));
                        DrawPinButton(g, pinR, accentBlue, softBlueBg, textPrimary, iconMuted);

                        DrawTooltipOrToast(g, fontSmall, waitCW, waitTopY);
                        UploadBitmap(bmp);
                    }
                    return;
                }

                // Mode 2: 3 Side-by-Side Capsules ("pills")
                if (_formMode == "pills")
                {
                    float gap = SF(7f);
                    float toolsW = SF(81f); // ⊶ + 📌 + ×
                    float availTotalW = Math.Max(SF(460f), _agyWidthPx - SF(24f));
                    int n = _items.Count;
                    float chromePerPill = SF(66f);
                    float dynamicMaxTextW = Math.Max(SF(74f), Math.Min(SF(220f), (availTotalW - toolsW - gap * n) / Math.Max(1, n) - chromePerPill));

                    float[] pillWidths = new float[n];
                    string[] displayTexts = new string[n];
                    bool[] truncated = new bool[n];
                    float totalRowW = 0f;

                    for (int i = 0; i < n; i++)
                    {
                        displayTexts[i] = !string.IsNullOrEmpty(_items[i].Label) ? _items[i].Label : _items[i].Text;
                        SizeF ts = mg.MeasureString(displayTexts[i], fontMain, 2400, sfLeftCenter);
                        truncated[i] = ts.Width > dynamicMaxTextW - SF(2f);
                        float tw = Math.Min(dynamicMaxTextW, ts.Width + SF(4f));
                        float gripW = (i == 0) ? SF(17f) : 0f;
                        float w = SF(6f) + gripW + SF(23f) + SF(7f) + tw + SF(7f) + SF(24f) + SF(6f);
                        pillWidths[i] = w;
                        totalRowW += w + gap;
                    }
                    totalRowW += toolsW;

                    int canvasW = (int)Math.Ceiling(totalRowW + padShadow * 2f);
                    using (Bitmap bmp = new Bitmap(canvasW, canvasH, PixelFormat.Format32bppArgb))
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        SetupGraphics(g);
                        float curX = padShadow;
                        float topY = tooltipReserveTop;

                        for (int i = 0; i < n; i++)
                        {
                            float pw = pillWidths[i];
                            RectangleF pr = new RectangleF(curX, topY, pw, pillH);
                            bool isHoverMain = (_hoverId == "fill" && _hoverIndex == i);
                            bool isHoverSend = (_hoverId == "send" && _hoverIndex == i);

                            DrawSoftPillShadow(g, pr, pillH / 2f);
                            using (GraphicsPath path = PillPath(pr, pillH / 2f))
                            using (SolidBrush fill = new SolidBrush(Color.FromArgb(254, 255, 255, 255)))
                            using (Pen border = new Pen((isHoverMain || isHoverSend) ? borderHover : borderRest, SF(1.05f)))
                            {
                                g.FillPath(fill, path);
                                g.DrawPath(border, path);
                            }

                            float ix = pr.X + SF(5f);
                            if (i == 0)
                            {
                                RectangleF gripRect = new RectangleF(ix, pr.Y, SF(17f), pillH);
                                DrawGripDots(g, gripRect, _hoverId == "grip");
                                _regions.Add(new HitRegion { Id = "grip", Index = 0, Bounds = gripRect, Tooltip = "按住自由拖动 · 双击锁回聊天框上沿" });
                                ix += SF(17f);
                            }
                            else
                            {
                                ix += SF(2f);
                            }

                            float badgeSz = SF(23f);
                            RectangleF badgeR = new RectangleF(ix, pr.Y + (pillH - badgeSz) / 2f, badgeSz, badgeSz);
                            float sendSz = SF(24f);
                            RectangleF sendR = new RectangleF(pr.Right - sendSz - SF(6f), pr.Y + (pillH - sendSz) / 2f, sendSz, sendSz);

                            RectangleF mainHitR = new RectangleF(badgeR.X - SF(2f), pr.Y + SF(3f), sendR.X - SF(4f) - (badgeR.X - SF(2f)), pillH - SF(6f));
                            if (isHoverMain)
                            {
                                using (GraphicsPath hp = PillPath(mainHitR, mainHitR.Height / 2f))
                                using (SolidBrush hb = new SolidBrush(Color.FromArgb(255, 245, 248, 255)))
                                {
                                    g.FillPath(hb, hp);
                                }
                            }

                            using (GraphicsPath bp = PillPath(badgeR, SF(7.5f)))
                            using (SolidBrush bb = new SolidBrush(softBlueBg))
                            {
                                g.FillPath(bb, bp);
                            }
                            if (i == 0)
                            {
                                DrawSparkle(g, CenterOf(badgeR), SF(5.6f), accentBlue);
                            }
                            else
                            {
                                using (SolidBrush ib = new SolidBrush(accentBlue))
                                {
                                    g.DrawString((i + 1).ToString(), fontIdx, ib, badgeR, sfCenter);
                                }
                            }

                            float textX = badgeR.Right + SF(7f);
                            float textW = Math.Max(SF(20f), sendR.X - SF(7f) - textX);
                            RectangleF textRect = new RectangleF(textX, pr.Y, textW, pillH);
                            using (SolidBrush tb = new SolidBrush(textPrimary))
                            {
                                g.DrawString(displayTexts[i], fontMain, tb, textRect, sfLeftCenter);
                            }

                            _regions.Add(new HitRegion
                            {
                                Id = "fill",
                                Index = i,
                                Bounds = mainHitR,
                                Tooltip = truncated[i] ? _items[i].Text : "点击直接显示到输入框"
                            });

                            using (GraphicsPath sp = PillPath(sendR, sendSz / 2f))
                            using (SolidBrush sb = new SolidBrush(isHoverSend ? accentBlue : softBlueBg))
                            {
                                g.FillPath(sb, sp);
                            }
                            DrawUpArrow(g, CenterOf(sendR), SF(9.0f), isHoverSend ? Color.White : accentBlue);
                            _regions.Add(new HitRegion { Id = "send", Index = i, Bounds = sendR, Tooltip = "一键直接发送" });

                            curX += pw + gap;
                        }

                        // Trailing tools capsule (⊶ shape + 📌 pin + × close)
                        RectangleF tr = new RectangleF(curX, topY + SF(2f), toolsW, pillH - SF(4f));
                        DrawSoftPillShadow(g, tr, tr.Height / 2f);
                        using (GraphicsPath tp = PillPath(tr, tr.Height / 2f))
                        using (SolidBrush tf = new SolidBrush(Color.FromArgb(254, 255, 255, 255)))
                        using (Pen tpen = new Pen(borderRest, SF(1.05f)))
                        {
                            g.FillPath(tf, tp);
                            g.DrawPath(tpen, tp);
                        }
                        RectangleF shapeR = new RectangleF(tr.X + SF(4f), tr.Y + SF(3f), SF(24f), tr.Height - SF(6f));
                        RectangleF pinR = new RectangleF(shapeR.Right + SF(1f), tr.Y + SF(3f), SF(24f), tr.Height - SF(6f));
                        RectangleF closeR = new RectangleF(pinR.Right + SF(1f), tr.Y + SF(3f), SF(23f), tr.Height - SF(6f));

                        DrawIconBtnHover(g, shapeR, _hoverId == "shape", false);
                        DrawShapeToggleIcon(g, CenterOf(shapeR), _hoverId == "shape" ? textPrimary : iconMuted);
                        _regions.Add(new HitRegion { Id = "shape", Index = 0, Bounds = shapeR, Tooltip = "切换形态：极简圆球 / 单颗胶囊" });

                        DrawPinButton(g, pinR, accentBlue, softBlueBg, textPrimary, iconMuted);

                        DrawIconBtnHover(g, closeR, _hoverId == "close", true);
                        DrawCloseIcon(g, CenterOf(closeR), SF(3.7f), _hoverId == "close" ? Color.FromArgb(255, 239, 68, 68) : iconMuted);
                        _regions.Add(new HitRegion { Id = "close", Index = 0, Bounds = closeR, Tooltip = "忽略本轮建议" });

                        DrawTooltipOrToast(g, fontSmall, canvasW, topY);
                        UploadBitmap(bmp);
                    }
                    return;
                }

                // Mode 1 (DSH Exact Style - media_1798015156964_78bd436e.png):
                // [ ⋮⋮ | ✦ | 追问建议正文... | Tab | | | ↻ | (↑) | ⊶ | (📌) | × ]
                string curText = !string.IsNullOrEmpty(_items[safeIdx].Label) ? _items[safeIdx].Label : _items[safeIdx].Text;
                float maxSingleTextW = Math.Max(SF(200f), Math.Min(SF(485f), _agyWidthPx - SF(245f)));
                SizeF singleTs = mg.MeasureString(curText, fontMain, 2600, sfLeftCenter);
                float singleTw = Math.Min(maxSingleTextW, singleTs.Width + SF(4f));
                bool isTruncated = singleTs.Width > maxSingleTextW - SF(2f);

                float tabW = SF(33f);
                float gripWidth = SF(19f);
                float badgeSize = SF(24f);
                float cyclePartW = _items.Count > 1 ? SF(26f) : 0f;
                float actionsW = cyclePartW + SF(27f) + SF(25f) + SF(25f) + SF(25f) + SF(6f);
                float pillW = SF(5f) + gripWidth + badgeSize + SF(9f) + singleTw + SF(8f) + tabW + SF(13f) + actionsW;

                int cW1 = (int)Math.Ceiling(Math.Max(pillW + padShadow * 2f, SF(300f)));
                using (Bitmap bmp = new Bitmap(cW1, canvasH, PixelFormat.Format32bppArgb))
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    SetupGraphics(g);
                    float pillX = (cW1 - pillW) / 2f;
                    float topY = tooltipReserveTop;
                    RectangleF pr = new RectangleF(pillX, topY, pillW, pillH);

                    DrawSoftPillShadow(g, pr, pillH / 2f);
                    using (GraphicsPath path = PillPath(pr, pillH / 2f))
                    using (SolidBrush fill = new SolidBrush(Color.FromArgb(254, 255, 255, 255)))
                    using (Pen border = new Pen((_hoverId == "fill" || _hoverId == "send") ? borderHover : borderRest, SF(1.05f)))
                    {
                        g.FillPath(fill, path);
                        g.DrawPath(border, path);
                    }

                    // 1. ⋮⋮ Drag Grip (always visible just like DSH!)
                    float x = pr.X + SF(4f);
                    RectangleF gripR = new RectangleF(x, pr.Y, gripWidth, pillH);
                    DrawGripDots(g, gripR, _hoverId == "grip");
                    _regions.Add(new HitRegion { Id = "grip", Index = 0, Bounds = gripR, Tooltip = "按住自由拖动 · 双击锁回聊天框上沿" });
                    x += gripWidth;

                    // 2. [✦] Badge + Prompt Text + [Tab] Keycap
                    RectangleF badgeR = new RectangleF(x, pr.Y + (pillH - badgeSize) / 2f, badgeSize, badgeSize);
                    float mainEndX = x + badgeSize + SF(9f) + singleTw + SF(8f) + tabW + SF(3f);
                    RectangleF mainHitR = new RectangleF(x - SF(2f), pr.Y + SF(3f), mainEndX - (x - SF(2f)), pillH - SF(6f));
                    if (_hoverId == "fill")
                    {
                        using (GraphicsPath hp = PillPath(mainHitR, mainHitR.Height / 2f))
                        using (SolidBrush hb = new SolidBrush(Color.FromArgb(255, 245, 248, 255)))
                        {
                            g.FillPath(hb, hp);
                        }
                    }

                    using (GraphicsPath bp = PillPath(badgeR, SF(7.5f)))
                    using (SolidBrush bb = new SolidBrush(softBlueBg))
                    {
                        g.FillPath(bb, bp);
                    }
                    DrawSparkle(g, CenterOf(badgeR), SF(5.8f), accentBlue);
                    x += badgeSize + SF(9f);

                    RectangleF textR = new RectangleF(x, pr.Y, singleTw, pillH);
                    using (SolidBrush tb = new SolidBrush(textPrimary))
                    {
                        g.DrawString(curText, fontMain, tb, textR, sfLeftCenter);
                    }
                    x += singleTw + SF(8f);

                    float kbdH = SF(20f);
                    RectangleF kbdR = new RectangleF(x, pr.Y + (pillH - kbdH) / 2f, tabW, kbdH);
                    using (GraphicsPath kp = PillPath(kbdR, SF(5f)))
                    using (SolidBrush kf = new SolidBrush(Color.FromArgb(255, 241, 245, 249)))
                    using (Pen kb = new Pen(Color.FromArgb(255, 203, 213, 225), SF(0.95f)))
                    using (SolidBrush kt = new SolidBrush(iconMuted))
                    {
                        g.FillPath(kf, kp);
                        g.DrawPath(kb, kp);
                        g.DrawString("Tab", fontSmall, kt, kbdR, sfCenter);
                    }
                    _regions.Add(new HitRegion
                    {
                        Id = "fill",
                        Index = safeIdx,
                        Bounds = mainHitR,
                        Tooltip = isTruncated ? _items[safeIdx].Text : "点击直接显示到输入框"
                    });
                    x += tabW + SF(7f);

                    // 3. Vertical Divider |
                    using (Pen sepPen = new Pen(Color.FromArgb(255, 226, 232, 240), SF(1f)))
                    {
                        g.DrawLine(sepPen, x, pr.Y + SF(11f), x, pr.Bottom - SF(11f));
                    }
                    x += SF(5f);

                    // 4. ↻ Cycle Candidate
                    if (_items.Count > 1)
                    {
                        RectangleF cycR = new RectangleF(x, pr.Y + (pillH - SF(24f)) / 2f, SF(24f), SF(24f));
                        DrawIconBtnHover(g, cycR, _hoverId == "next", false);
                        DrawRefreshIcon(g, CenterOf(cycR), SF(4.9f), _hoverId == "next" ? textPrimary : iconMuted);
                        _regions.Add(new HitRegion
                        {
                            Id = "next",
                            Index = 0,
                            Bounds = cycR,
                            Tooltip = "切换候选 (" + (safeIdx + 1) + "/" + _items.Count + ")"
                        });
                        x += SF(26f);
                    }

                    // 5. (↑) Soft-Blue Direct Send
                    float sendSz = SF(24f);
                    RectangleF sendR = new RectangleF(x, pr.Y + (pillH - sendSz) / 2f, sendSz, sendSz);
                    bool hvSend = (_hoverId == "send");
                    using (GraphicsPath sp = PillPath(sendR, SF(8.5f)))
                    using (SolidBrush sb = new SolidBrush(hvSend ? accentBlue : softBlueBg))
                    {
                        g.FillPath(sb, sp);
                    }
                    DrawUpArrow(g, CenterOf(sendR), SF(9.0f), hvSend ? Color.White : accentBlue);
                    _regions.Add(new HitRegion { Id = "send", Index = safeIdx, Bounds = sendR, Tooltip = "一键直接发送" });
                    x += sendSz + SF(3f);

                    // 6. ⊶ Shape Switcher (matching DSH icon order: ↻ ↑ ⊶ 📌 ×)
                    RectangleF shapeBtnR = new RectangleF(x, pr.Y + (pillH - SF(24f)) / 2f, SF(24f), SF(24f));
                    DrawIconBtnHover(g, shapeBtnR, _hoverId == "shape", false);
                    DrawShapeToggleIcon(g, CenterOf(shapeBtnR), _hoverId == "shape" ? textPrimary : iconMuted);
                    _regions.Add(new HitRegion { Id = "shape", Index = 0, Bounds = shapeBtnR, Tooltip = "切换形态：三颗并排胶囊 / 极简圆球" });
                    x += SF(25f);

                    // 7. 📌 Composer-Border Auto-Track Lock Button
                    RectangleF pinBtnR = new RectangleF(x, pr.Y + (pillH - SF(24f)) / 2f, SF(24f), SF(24f));
                    DrawPinButton(g, pinBtnR, accentBlue, softBlueBg, textPrimary, iconMuted);
                    x += SF(25f);

                    // 8. × Dismiss Current Turn Suggestion (returns to "等待下一句建议")
                    RectangleF closeBtnR = new RectangleF(x, pr.Y + (pillH - SF(24f)) / 2f, SF(24f), SF(24f));
                    DrawIconBtnHover(g, closeBtnR, _hoverId == "close", true);
                    DrawCloseIcon(g, CenterOf(closeBtnR), SF(3.7f), _hoverId == "close" ? Color.FromArgb(255, 239, 68, 68) : iconMuted);
                    _regions.Add(new HitRegion { Id = "close", Index = 0, Bounds = closeBtnR, Tooltip = "忽略本轮建议" });

                    DrawTooltipOrToast(g, fontSmall, cW1, topY);
                    UploadBitmap(bmp);
                }
            }
        }

        private void DrawIconBtnHover(Graphics g, RectangleF r, bool hovered, bool isDanger)
        {
            if (!hovered) return;
            Color bg = isDanger ? Color.FromArgb(255, 254, 242, 242) : Color.FromArgb(255, 241, 245, 249);
            using (GraphicsPath p = PillPath(r, r.Height / 2f))
            using (SolidBrush b = new SolidBrush(bg))
            {
                g.FillPath(b, p);
            }
        }

        private void DrawTooltipOrToast(Graphics g, Font font, int canvasW, float pillTopY)
        {
            string bubble = _toastText;
            bool isToast = !string.IsNullOrEmpty(bubble);
            if (!isToast && !string.IsNullOrEmpty(_hoverId))
            {
                for (int i = 0; i < _regions.Count; i++)
                {
                    HitRegion reg = _regions[i];
                    if (reg.Id == _hoverId && (reg.Index == _hoverIndex || _hoverIndex < 0) && !string.IsNullOrEmpty(reg.Tooltip))
                    {
                        bubble = reg.Tooltip;
                        break;
                    }
                }
            }
            if (string.IsNullOrEmpty(bubble)) return;

            SizeF ts = g.MeasureString(bubble, font, (int)Math.Max(120, canvasW - SF(20f)));
            float bw = Math.Min(canvasW - SF(12f), ts.Width + SF(20f));
            float bh = Math.Min(pillTopY - SF(5f), Math.Max(SF(25f), ts.Height + SF(8f)));
            RectangleF br = new RectangleF((canvasW - bw) / 2f, pillTopY - bh - SF(5f), bw, bh);

            using (GraphicsPath p = PillPath(br, bh / 2f))
            using (SolidBrush fill = new SolidBrush(isToast ? Color.FromArgb(242, 15, 23, 42) : Color.FromArgb(252, 255, 255, 255)))
            using (Pen pen = new Pen(isToast ? Color.FromArgb(50, 255, 255, 255) : Color.FromArgb(195, 226, 232, 240), SF(1f)))
            using (SolidBrush tb = new SolidBrush(isToast ? Color.White : Color.FromArgb(255, 51, 65, 85)))
            {
                g.FillPath(fill, p);
                g.DrawPath(pen, p);
                StringFormat sf = new StringFormat();
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                sf.Trimming = StringTrimming.EllipsisCharacter;
                sf.FormatFlags = StringFormatFlags.NoWrap;
                g.DrawString(bubble, font, tb, br, sf);
            }
        }

        private static PointF CenterOf(RectangleF r)
        {
            return new PointF(r.X + r.Width / 2f, r.Y + r.Height / 2f);
        }

        private static void SetupGraphics(Graphics g)
        {
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.Clear(Color.Transparent);
        }

        private void UploadBitmap(Bitmap bmp)
        {
            bool hasComp;
            Rectangle comp;
            lock (_uiaLock)
            {
                hasComp = _hasComposerRect;
                comp = _composerRect;
            }

            Point destPt = Location;
            if (!_dragging)
            {
                destPt = ComputeTargetLocation(bmp.Width, bmp.Height, hasComp, comp);
            }
            else if (Width != bmp.Width || Height != bmp.Height)
            {
                int oldCenterX = Left + Width / 2;
                int oldBottom = Top + Height;
                destPt = new Point(oldCenterX - bmp.Width / 2, oldBottom - bmp.Height);
            }

            if (Width != bmp.Width || Height != bmp.Height)
            {
                Size = new Size(bmp.Width, bmp.Height);
            }
            if (Left != destPt.X || Top != destPt.Y)
            {
                Location = destPt;
            }

            IntPtr screenDc = Win32.GetDC(IntPtr.Zero);
            IntPtr memDc = Win32.CreateCompatibleDC(screenDc);
            IntPtr hBitmap = IntPtr.Zero;
            IntPtr oldBitmap = IntPtr.Zero;
            try
            {
                hBitmap = bmp.GetHbitmap(Color.FromArgb(0));
                oldBitmap = Win32.SelectObject(memDc, hBitmap);
                Win32.POINT topPos = new Win32.POINT(destPt.X, destPt.Y);
                Win32.SIZE size = new Win32.SIZE(bmp.Width, bmp.Height);
                Win32.POINT ptSrc = new Win32.POINT(0, 0);
                Win32.BLENDFUNCTION blend = new Win32.BLENDFUNCTION();
                blend.BlendOp = Win32.AC_SRC_OVER;
                blend.BlendFlags = 0;
                blend.SourceConstantAlpha = 255;
                blend.AlphaFormat = Win32.AC_SRC_ALPHA;
                Win32.UpdateLayeredWindow(Handle, screenDc, ref topPos, ref size, memDc, ref ptSrc, 0, ref blend, Win32.ULW_ALPHA);
            }
            finally
            {
                if (oldBitmap != IntPtr.Zero) Win32.SelectObject(memDc, oldBitmap);
                if (hBitmap != IntPtr.Zero) Win32.DeleteObject(hBitmap);
                Win32.DeleteDC(memDc);
                Win32.ReleaseDC(IntPtr.Zero, screenDc);
            }
        }

        private HitRegion HitTest(Point clientPt)
        {
            for (int i = _regions.Count - 1; i >= 0; i--)
            {
                if (_regions[i].Bounds.Contains(clientPt.X, clientPt.Y))
                    return _regions[i];
            }
            return null;
        }

        protected override void OnMouseWheel(MouseEventArgs e)
        {
            base.OnMouseWheel(e);
            if (!_isIdleCapsule && _formMode == "capsule" && _items.Count > 1)
            {
                int dir = e.Delta < 0 ? 1 : -1;
                _activeIndex = (_activeIndex + dir + _items.Count) % _items.Count;
                ShowToast("候选 " + (_activeIndex + 1) + "/" + _items.Count);
                _needsRepaint = true;
            }
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (_dragging)
            {
                Point cur = Cursor.Position;
                int dx = cur.X - _dragStartScreen.X;
                int dy = cur.Y - _dragStartScreen.Y;
                if (!_dragMoved && Math.Sqrt(dx * dx + dy * dy) >= 5.0)
                {
                    _dragMoved = true;
                    // Dragging ⋮⋮ automatically switches to unlocked custom offset mode; clicking 📌 snaps back to composer border!
                    if (_pinned)
                    {
                        _pinned = false;
                        _needsRepaint = true;
                    }
                    Cursor = Cursors.SizeAll;
                }
                if (_dragMoved)
                {
                    Location = new Point(_dragWindowOrigin.X + dx, _dragWindowOrigin.Y + dy);
                    UpdateRelativeOffsetFromCurrentLocation();
                }
                return;
            }

            HitRegion hit = HitTest(e.Location);
            string nextId = hit != null ? hit.Id : null;
            int nextIdx = hit != null ? hit.Index : -1;
            Cursor = nextId == "grip" ? Cursors.SizeAll : (nextId != null ? Cursors.Hand : Cursors.Default);

            if (nextId != _hoverId || nextIdx != _hoverIndex)
            {
                _hoverId = nextId;
                _hoverIndex = nextIdx;
                _needsRepaint = true;
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            if (_hoverId != null || _orbExpanded)
            {
                _hoverId = null;
                _hoverIndex = -1;
                if (_formMode == "ball") _orbExpanded = false;
                _needsRepaint = true;
            }
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left) return;
            if (_pinned) return; // Position offset is locked while 📌 is active; still auto-tracks composer top border!

            HitRegion hit = HitTest(e.Location);
            if (hit != null && (hit.Id == "grip" || hit.Id == "orb-expand"))
            {
                _dragging = true;
                _dragMoved = false;
                _dragStartScreen = Cursor.Position;
                _dragWindowOrigin = Location;
                Capture = true;
            }
        }

        protected override void OnMouseDoubleClick(MouseEventArgs e)
        {
            base.OnMouseDoubleClick(e);
            HitRegion hit = HitTest(e.Location);
            if (hit != null && hit.Id == "grip")
            {
                _pinned = true;
                _hasCustomOffset = false;
                SaveLayoutPrefs();
                ShowToast("已锁死追踪聊天框上沿");
                _needsRepaint = true;
            }
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (_dragging)
            {
                Capture = false;
                bool wasMoved = _dragMoved;
                _dragging = false;
                _dragMoved = false;
                if (wasMoved)
                {
                    SaveLayoutPrefs();
                    Cursor = Cursors.Default;
                    return;
                }
            }

            HitRegion hit = HitTest(e.Location);
            if (hit == null) return;

            if (e.Button == MouseButtons.Right && hit.Id == "next" && _items.Count > 1)
            {
                _activeIndex = (_activeIndex - 1 + _items.Count) % _items.Count;
                ShowToast("候选 " + (_activeIndex + 1) + "/" + _items.Count);
                _needsRepaint = true;
                return;
            }

            if (e.Button != MouseButtons.Left) return;

            if (hit.Id == "grip")
            {
                ShowToast(_pinned ? "已锁死追踪聊天框上沿（点右侧 📌 可解锁微调偏移，双击复位）" : "按住拖动微调相对偏移 · 双击复位默认居中");
            }
            else if (hit.Id == "orb-expand")
            {
                _orbExpanded = true;
                _needsRepaint = true;
            }
            else if (hit.Id == "next")
            {
                _activeIndex = (_activeIndex + 1) % Math.Max(1, _items.Count);
                ShowToast("候选 " + (_activeIndex + 1) + "/" + _items.Count);
                _needsRepaint = true;
            }
            else if (hit.Id == "pin")
            {
                _pinned = !_pinned;
                SaveLayoutPrefs();
                ShowToast(_pinned ? "已锁定位置并实时跟随聊天框高度变化" : "已解锁：可按住 ⋮⋮ 微调相对位置（双击复位）");
                _needsRepaint = true;
            }
            else if (hit.Id == "shape")
            {
                _orbExpanded = false;
                _formMode = _formMode == "capsule" ? "pills" : (_formMode == "pills" ? "ball" : "capsule");
                SaveLayoutPrefs();
                string label = _formMode == "capsule" ? "单颗胶囊 (DSH 同款)" : (_formMode == "pills" ? "三颗并排胶囊" : "极简圆球");
                ShowToast("形态：" + label);
                _needsRepaint = true;
            }
            else if (hit.Id == "close")
            {
                DismissCurrentSessionSuggestions();
            }
            else if (hit.Id == "fill")
            {
                if (_items.Count == 0) return;
                int idx = Math.Max(0, Math.Min(hit.Index, _items.Count - 1));
                PasteIntoAntigravity(_items[idx].Text, false);
            }
            else if (hit.Id == "send")
            {
                if (_items.Count == 0) return;
                int idx = Math.Max(0, Math.Min(hit.Index, _items.Count - 1));
                TriggerDirectSend(_items[idx].Text);
            }
        }

        private void UpdateRelativeOffsetFromCurrentLocation()
        {
            bool hasComp;
            Rectangle comp;
            lock (_uiaLock)
            {
                hasComp = _hasComposerRect;
                comp = _composerRect;
            }

            if (hasComp && comp.Width >= 240)
            {
                int pillCenterX = Left + Width / 2;
                int pillCenterY = Top + (Height - PillCenterFromBottomPx);
                _customRelX = Math.Max(-0.2, Math.Min(1.2, (double)(pillCenterX - comp.Left) / comp.Width));
                _customTopOffsetDip = Math.Max(-450.0, Math.Min(250.0, (pillCenterY - comp.Top) / _scale));
                _hasCustomOffset = true;
            }
        }

        private void ShowToast(string msg)
        {
            _toastText = msg;
            _toastUntil = DateTime.UtcNow.AddMilliseconds(1600);
            _needsRepaint = true;
        }

        private static long UnixTimeMs()
        {
            return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        }

        private void DismissCurrentSessionSuggestions()
        {
            // Just like DSH: clicking × clears this session's current suggestion back to "等待下一句建议" without killing the dock!
            string prevBatch = _batchId;
            string prevConv = _activeConvId;
            _items.Clear();
            _isIdleCapsule = true;
            _idleLabel = IdleDefaultLabel;
            _needsRepaint = true;

            for (int i = 0; i < _allSessions.Count; i++)
            {
                if (_allSessions[i].ConversationId == prevConv)
                {
                    _allSessions[i].Status = "dismissed";
                    _allSessions[i].Items.Clear();
                }
            }

            try
            {
                var dismissCmd = new Dictionary<string, object>
                {
                    { "id", Guid.NewGuid().ToString("N") },
                    { "conversationId", prevConv },
                    { "batchId", prevBatch },
                    { "action", "dismiss" },
                    { "ts", UnixTimeMs() }
                };
                WriteJsonAtomic(_cmdPath, dismissCmd);
            }
            catch { }
        }

        private void TransitionActiveSessionToRunningLocally()
        {
            _items.Clear();
            _isIdleCapsule = true;
            _idleLabel = RunningDefaultLabel;
            _needsRepaint = true;
            for (int i = 0; i < _allSessions.Count; i++)
            {
                if (_allSessions[i].ConversationId == _activeConvId)
                {
                    _allSessions[i].Status = "running";
                    _allSessions[i].Items.Clear();
                }
            }
        }

        private void CheckIncomingFillRequest()
        {
            try
            {
                if (!File.Exists(_fillReqPath)) return;
                DateTime wt = File.GetLastWriteTimeUtc(_fillReqPath);
                if (wt == _lastFillReqWrite) return;
                _lastFillReqWrite = wt;

                var dict = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(_fillReqPath, Encoding.UTF8));
                if (dict == null) return;
                string id = dict.ContainsKey("id") ? Convert.ToString(dict["id"]) : "";
                string text = dict.ContainsKey("text") ? Convert.ToString(dict["text"]) : "";
                long ts = dict.ContainsKey("ts") ? Convert.ToInt64(dict["ts"]) : 0;
                if (string.IsNullOrEmpty(id) || id == _lastHandledFillId || string.IsNullOrWhiteSpace(text)) return;
                if (Math.Abs(UnixTimeMs() - ts) > 8000) return;

                _lastHandledFillId = id;
                PasteIntoAntigravity(text.Trim(), false);
            }
            catch { }
        }

        private void FocusComposerEditor()
        {
            AutomationElement editor = null;
            lock (_uiaLock)
            {
                editor = _cachedEditorEl;
            }
            if (editor != null)
            {
                try
                {
                    editor.SetFocus();
                    return;
                }
                catch
                {
                    lock (_uiaLock) { _cachedEditorEl = null; }
                    _uiaForceReacquire = true;
                    try { _uiaWake.Set(); } catch { }
                }
            }

            // Immediate fallback if editor wasn't cached yet: query ComboBox inside Antigravity window
            if (_agyHwnd != IntPtr.Zero && Win32.IsWindow(_agyHwnd))
            {
                try
                {
                    AutomationElement root = AutomationElement.FromHandle(_agyHwnd);
                    if (root != null)
                    {
                        PropertyCondition comboCond = new PropertyCondition(
                            AutomationElement.ControlTypeProperty, ControlType.ComboBox);
                        AutomationElement cb = root.FindFirst(TreeScope.Descendants, comboCond);
                        if (cb != null)
                        {
                            lock (_uiaLock) { _cachedEditorEl = cb; }
                            cb.SetFocus();
                        }
                    }
                }
                catch { }
            }
        }

        private void PasteIntoAntigravity(string promptText, bool pressEnterAfter)
        {
            if (string.IsNullOrWhiteSpace(promptText)) return;

            Image savedClipImage = null;
            try
            {
                if (Clipboard.ContainsImage())
                    savedClipImage = Clipboard.GetImage();
            }
            catch { }

            try { Clipboard.SetText(promptText); } catch { }

            if (_agyHwnd != IntPtr.Zero && Win32.IsWindow(_agyHwnd))
            {
                Win32.SetForegroundWindow(_agyHwnd);
                FocusComposerEditor();

                System.Windows.Forms.Timer selectTimer = new System.Windows.Forms.Timer();
                selectTimer.Interval = 38;
                selectTimer.Tick += delegate
                {
                    selectTimer.Stop();
                    selectTimer.Dispose();
                    FocusComposerEditor();
                    SendKeyChord(Win32.VK_CONTROL, Win32.VK_A);

                    System.Windows.Forms.Timer pasteTimer = new System.Windows.Forms.Timer();
                    pasteTimer.Interval = 24;
                    pasteTimer.Tick += delegate
                    {
                        pasteTimer.Stop();
                        pasteTimer.Dispose();
                        SendCtrlV(pressEnterAfter);

                        if (savedClipImage != null)
                        {
                            System.Windows.Forms.Timer restoreTimer = new System.Windows.Forms.Timer();
                            restoreTimer.Interval = 240;
                            restoreTimer.Tick += delegate
                            {
                                restoreTimer.Stop();
                                restoreTimer.Dispose();
                                try { Clipboard.SetImage(savedClipImage); } catch { }
                                savedClipImage.Dispose();
                            };
                            restoreTimer.Start();
                        }
                    };
                    pasteTimer.Start();
                };
                selectTimer.Start();
            }

            if (pressEnterAfter)
            {
                TransitionActiveSessionToRunningLocally();
            }
        }

        private void TriggerDirectSend(string promptText)
        {
            if (string.IsNullOrWhiteSpace(promptText)) return;
            string cmdId = Guid.NewGuid().ToString("N");
            string targetBatch = _batchId;
            string targetConv = _activeConvId;

            try
            {
                var cmd = new Dictionary<string, object>
                {
                    { "id", cmdId },
                    { "conversationId", targetConv },
                    { "batchId", targetBatch },
                    { "action", "send" },
                    { "text", promptText },
                    { "ts", UnixTimeMs() }
                };
                WriteJsonAtomic(_cmdPath, cmd);
            }
            catch
            {
                PasteIntoAntigravity(promptText, true);
                return;
            }

            TransitionActiveSessionToRunningLocally();

            System.Windows.Forms.Timer fallbackTimer = new System.Windows.Forms.Timer();
            fallbackTimer.Interval = 420;
            fallbackTimer.Tick += delegate
            {
                fallbackTimer.Stop();
                fallbackTimer.Dispose();
                try
                {
                    if (File.Exists(_ackPath))
                    {
                        string ackRaw = File.ReadAllText(_ackPath, Encoding.UTF8);
                        if (ackRaw.IndexOf(cmdId, StringComparison.Ordinal) >= 0)
                            return;
                    }
                }
                catch { }
                PasteIntoAntigravity(promptText, true);
            };
            fallbackTimer.Start();
        }

        private static void SendKeyChord(ushort modVk, ushort keyVk)
        {
            Win32.INPUT[] seq = new Win32.INPUT[]
            {
                KeyInput(modVk, false),
                KeyInput(keyVk, false),
                KeyInput(keyVk, true),
                KeyInput(modVk, true)
            };
            Win32.SendInput((uint)seq.Length, seq, Marshal.SizeOf(typeof(Win32.INPUT)));
        }

        private static void SendCtrlV(bool withEnter)
        {
            SendKeyChord(Win32.VK_CONTROL, Win32.VK_V);

            if (withEnter)
            {
                System.Windows.Forms.Timer enterTimer = new System.Windows.Forms.Timer();
                enterTimer.Interval = 65;
                enterTimer.Tick += delegate
                {
                    enterTimer.Stop();
                    enterTimer.Dispose();
                    Win32.INPUT[] enterSeq = new Win32.INPUT[]
                    {
                        KeyInput(Win32.VK_RETURN, false),
                        KeyInput(Win32.VK_RETURN, true)
                    };
                    Win32.SendInput((uint)enterSeq.Length, enterSeq, Marshal.SizeOf(typeof(Win32.INPUT)));
                };
                enterTimer.Start();
            }
        }

        private static Win32.INPUT KeyInput(ushort vk, bool up)
        {
            Win32.INPUT inp = new Win32.INPUT();
            inp.type = Win32.INPUT_KEYBOARD;
            inp.U.ki = new Win32.KEYBDINPUT { wVk = vk, dwFlags = up ? Win32.KEYEVENTF_KEYUP : 0 };
            return inp;
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            try { Win32.SetProcessDpiAwarenessContext(new IntPtr(-4)); }
            catch { try { Win32.SetProcessDPIAware(); } catch { } }

            bool createdNew;
            using (Mutex mutex = new Mutex(true, @"Local\AntigravityPromptPillsOverlay_v1", out createdNew))
            {
                if (!createdNew) return;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                string baseDir = (args != null && args.Length > 0 && Directory.Exists(args[0]))
                    ? args[0]
                    : AppDomain.CurrentDomain.BaseDirectory;
                Application.Run(new PillOverlayForm(baseDir));
            }
        }
    }
}
