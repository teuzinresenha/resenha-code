// Interface do instalador do Resenha Code: janela sem borda com tema escuro do app, selo de status,
// barra de progresso desenhada e botoes arredondados. Compilado junto de ResenhaCodeSetup.cs
// (csc.exe do .NET Framework 4.x, C# 5). Nao depende de recursos externos.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace ResenhaSetup
{
    // Paleta e primitivas de desenho compartilhadas pela janela do instalador.
    internal static class Ui
    {
        public static readonly Color Bg = Color.FromArgb(10, 12, 16);
        public static readonly Color Panel = Color.FromArgb(16, 20, 27);
        public static readonly Color PanelBorder = Color.FromArgb(30, 40, 54);
        public static readonly Color Text = Color.FromArgb(238, 242, 247);
        public static readonly Color Muted = Color.FromArgb(147, 161, 179);
        public static readonly Color Accent = Color.FromArgb(10, 132, 255);
        public static readonly Color AccentHover = Color.FromArgb(52, 154, 255);
        public static readonly Color AccentDown = Color.FromArgb(10, 108, 216);
        public static readonly Color Success = Color.FromArgb(126, 198, 153);
        public static readonly Color Danger = Color.FromArgb(224, 108, 117);

        public static GraphicsPath RoundRect(RectangleF r, float radius)
        {
            GraphicsPath path = new GraphicsPath();
            float d = radius * 2f;
            if (d <= 0.5f || r.Width <= 0f || r.Height <= 0f)
            {
                path.AddRectangle(r);
                return path;
            }
            if (d > r.Width) d = r.Width;
            if (d > r.Height) d = r.Height;
            path.AddArc(r.X, r.Y, d, d, 180f, 90f);
            path.AddArc(r.Right - d, r.Y, d, d, 270f, 90f);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0f, 90f);
            path.AddArc(r.X, r.Bottom - d, d, d, 90f, 90f);
            path.CloseFigure();
            return path;
        }

        public static void FillRound(Graphics g, RectangleF r, float radius, Color color)
        {
            using (GraphicsPath path = RoundRect(r, radius))
            using (SolidBrush brush = new SolidBrush(color))
            {
                g.FillPath(brush, path);
            }
        }

        public static void StrokeRound(Graphics g, RectangleF r, float radius, Color color, float width)
        {
            using (GraphicsPath path = RoundRect(r, radius))
            using (Pen pen = new Pen(color, width))
            {
                g.DrawPath(pen, path);
            }
        }
    }

    // Botao chapado com cantos arredondados, desenhado a mao para manter a paleta escura.
    internal sealed class FlatButton : Button
    {
        public Color FillColor = Color.FromArgb(22, 27, 36);
        public Color HoverColor = Color.FromArgb(32, 40, 54);
        public Color DownColor = Color.FromArgb(18, 22, 30);
        public Color DisabledColor = Color.FromArgb(18, 22, 30);
        public Color BorderColor = Color.FromArgb(30, 40, 54);
        public int Radius = 8;

        private bool hover;
        private bool down;

        public FlatButton()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            BackColor = Color.Transparent;
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            UseMnemonic = false;
        }

        protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = false; down = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) { down = true; Invalidate(); } base.OnMouseDown(e); }
        protected override void OnMouseUp(MouseEventArgs e) { down = false; Invalidate(); base.OnMouseUp(e); }
        protected override void OnEnabledChanged(EventArgs e) { hover = false; down = false; Invalidate(); base.OnEnabledChanged(e); }
        protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
        protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            RectangleF rect = new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f);

            Color fill;
            Color fore;
            if (!Enabled)
            {
                fill = DisabledColor;
                fore = Ui.Muted;
            }
            else
            {
                fill = down ? DownColor : (hover ? HoverColor : FillColor);
                fore = ForeColor;
            }

            Ui.FillRound(g, rect, Radius, fill);
            if (BorderColor.A != 0) Ui.StrokeRound(g, rect, Radius, BorderColor, 1f);
            if (Focused && ShowFocusCues) Ui.StrokeRound(g, rect, Radius, Ui.Accent, 1.5f);

            TextFormatFlags flags = TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter
                | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding;
            TextRenderer.DrawText(g, Text, Font, new Rectangle(0, 0, Width, Height), fore, flags);
        }
    }

    // Barra de progresso fina com preenchimento em gradiente e modo indeterminado animado.
    internal sealed class SlimBar : Control
    {
        private int value;
        private bool indeterminate = true;
        private float phase;

        public SlimBar()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            BackColor = Color.Transparent;
            TabStop = false;
        }

        public int Value
        {
            get { return value; }
            set
            {
                int v = Math.Max(0, Math.Min(100, value));
                if (v == this.value) return;
                this.value = v;
                Invalidate();
            }
        }

        public bool Indeterminate
        {
            get { return indeterminate; }
            set
            {
                if (indeterminate == value) return;
                indeterminate = value;
                Invalidate();
            }
        }

        public float Phase
        {
            set
            {
                phase = value;
                if (indeterminate) Invalidate();
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (Width <= 0 || Height <= 0) return;

            float h = Math.Max(6f, Height * 0.5f);
            RectangleF track = new RectangleF(0f, (Height - h) / 2f, Width, h);
            float radius = h / 2f;
            Ui.FillRound(g, track, radius, Color.FromArgb(26, 34, 46));
            if (!indeterminate && value <= 0) return;

            using (GraphicsPath clip = Ui.RoundRect(track, radius))
            using (LinearGradientBrush brush = new LinearGradientBrush(
                new RectangleF(0f, track.Y, Width, track.Height),
                Color.FromArgb(10, 132, 255), Color.FromArgb(159, 198, 232), 0f))
            {
                g.SetClip(clip, CombineMode.Intersect);
                if (indeterminate)
                {
                    float seg = Math.Max(Width * 0.22f, 44f);
                    float travel = Width + seg;
                    float x = -seg + ((phase % 1f) * travel);
                    g.FillRectangle(brush, x, track.Y, seg, track.Height);
                }
                else
                {
                    float fill = Math.Max(radius * 2f, Width * value / 100f);
                    if (fill > Width) fill = Width;
                    g.FillRectangle(brush, track.X, track.Y, fill, track.Height);
                }
                g.ResetClip();
            }
        }
    }

    // Selo circular de estado: 0 = trabalhando (arco girando), 1 = concluido, 2 = falha.
    internal sealed class StatusBadge : Control
    {
        private int state;
        private float spin;

        public StatusBadge()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            BackColor = Color.Transparent;
            TabStop = false;
        }

        public int State
        {
            get { return state; }
            set { state = value; Invalidate(); }
        }

        public float Spin
        {
            set { spin = value; Invalidate(); }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            float w = Width, h = Height;
            if (w <= 2f || h <= 2f) return;

            Color color = state == 1 ? Ui.Success : (state == 2 ? Ui.Danger : Ui.Accent);
            using (SolidBrush halo = new SolidBrush(Color.FromArgb(26, color)))
            {
                g.FillEllipse(halo, 0.5f, 0.5f, w - 1f, h - 1f);
            }

            if (state == 0)
            {
                float stroke = Math.Max(2f, w * 0.075f);
                float d = w * 0.56f;
                RectangleF ring = new RectangleF((w - d) / 2f, (h - d) / 2f, d, d);
                using (Pen track = new Pen(Color.FromArgb(44, 56, 74), stroke)) g.DrawEllipse(track, ring);
                using (Pen arc = new Pen(color, stroke))
                {
                    arc.StartCap = LineCap.Round;
                    arc.EndCap = LineCap.Round;
                    g.DrawArc(arc, ring, spin, 110f);
                }
                return;
            }

            float dd = w * 0.66f;
            using (SolidBrush disc = new SolidBrush(color)) g.FillEllipse(disc, (w - dd) / 2f, (h - dd) / 2f, dd, dd);
            using (Pen mark = new Pen(Ui.Bg, Math.Max(2f, w * 0.068f)))
            {
                mark.StartCap = LineCap.Round;
                mark.EndCap = LineCap.Round;
                float cx = w / 2f, cy = h / 2f;
                if (state == 1)
                {
                    PointF[] pts = new PointF[]
                    {
                        new PointF(cx - w * 0.14f, cy + h * 0.01f),
                        new PointF(cx - w * 0.035f, cy + h * 0.11f),
                        new PointF(cx + w * 0.145f, cy - h * 0.10f)
                    };
                    g.DrawLines(mark, pts);
                }
                else
                {
                    g.DrawLine(mark, cx - w * 0.10f, cy - h * 0.10f, cx + w * 0.10f, cy + h * 0.10f);
                    g.DrawLine(mark, cx + w * 0.10f, cy - h * 0.10f, cx - w * 0.10f, cy + h * 0.10f);
                }
            }
        }
    }

    // Janela do instalador: arrasta pelo fundo, fecha pelo X ou pelo botao, anima enquanto extrai.
    internal sealed class SetupForm : Form
    {
        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();
        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        private readonly SetupOptions options;
        private readonly float scale;
        private readonly Label titleLabel;
        private readonly Label subLabel;
        private readonly Label statusLabel;
        private readonly Label percentLabel;
        private readonly Label notesLabel;
        private readonly StatusBadge badge;
        private readonly SlimBar bar;
        private readonly FlatButton openButton;
        private readonly FlatButton closeButton;
        private readonly FlatButton closeX;
        private readonly List<string> notes = new List<string>();
        private System.Windows.Forms.Timer pulse;
        private Bitmap iconBitmap;
        private float spin;
        private bool finished;
        private bool success;
        private string errorMessage = "";
        private int exitCode = 1;

        public int ExitCode { get { return exitCode; } }

        public SetupForm(SetupOptions options)
        {
            this.options = options;
            using (Graphics screen = Graphics.FromHwnd(IntPtr.Zero)) scale = screen.DpiX / 96f;

            Text = "Resenha Code Setup";
            Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            FormBorderStyle = FormBorderStyle.None;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = new Size(S(640), S(400));
            BackColor = Ui.Bg;
            ForeColor = Ui.Text;
            KeyPreview = true;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);

            using (GraphicsPath region = Ui.RoundRect(new RectangleF(0f, 0f, ClientSize.Width, ClientSize.Height), S(14)))
            {
                Region = new Region(region);
            }

            titleLabel = new Label();
            titleLabel.Text = "Resenha Code";
            titleLabel.Font = new Font("Segoe UI", 19F, FontStyle.Bold, GraphicsUnit.Point);
            titleLabel.ForeColor = Ui.Text;
            titleLabel.BackColor = Color.Transparent;
            titleLabel.AutoSize = true;
            titleLabel.Location = new Point(S(82), S(22));
            Controls.Add(titleLabel);

            subLabel = new Label();
            subLabel.Text = "Instalador · OpenCode modificado + Auto WARP, visão em tempo real e ditado local";
            subLabel.Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            subLabel.ForeColor = Ui.Muted;
            subLabel.BackColor = Color.Transparent;
            subLabel.AutoSize = false;
            subLabel.Location = new Point(S(84), S(62));
            subLabel.Size = new Size(S(520), S(20));
            Controls.Add(subLabel);

            badge = new StatusBadge();
            badge.Location = new Point(S(44), S(188));
            badge.Size = new Size(S(40), S(40));
            Controls.Add(badge);

            statusLabel = new Label();
            statusLabel.Text = "Preparando instalação...";
            statusLabel.Font = new Font("Segoe UI", 11F, FontStyle.Bold, GraphicsUnit.Point);
            statusLabel.ForeColor = Ui.Text;
            statusLabel.BackColor = Color.Transparent;
            statusLabel.AutoEllipsis = true;
            statusLabel.AutoSize = false;
            statusLabel.Location = new Point(S(96), S(190));
            statusLabel.Size = new Size(S(430), S(26));
            Controls.Add(statusLabel);

            percentLabel = new Label();
            percentLabel.Text = "0%";
            percentLabel.Font = new Font("Segoe UI", 11F, FontStyle.Bold, GraphicsUnit.Point);
            percentLabel.ForeColor = Ui.Muted;
            percentLabel.BackColor = Color.Transparent;
            percentLabel.TextAlign = ContentAlignment.MiddleRight;
            percentLabel.AutoSize = false;
            percentLabel.Location = new Point(S(532), S(190));
            percentLabel.Size = new Size(S(64), S(26));
            Controls.Add(percentLabel);

            bar = new SlimBar();
            bar.Location = new Point(S(44), S(240));
            bar.Size = new Size(S(552), S(16));
            Controls.Add(bar);

            notesLabel = new Label();
            notesLabel.Text = "";
            notesLabel.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular, GraphicsUnit.Point);
            notesLabel.ForeColor = Ui.Muted;
            notesLabel.BackColor = Color.Transparent;
            notesLabel.AutoEllipsis = true;
            notesLabel.AutoSize = false;
            notesLabel.Location = new Point(S(30), S(288));
            notesLabel.Size = new Size(S(580), S(40));
            Controls.Add(notesLabel);

            openButton = new FlatButton();
            openButton.Text = "Abrir Resenha Code";
            openButton.Font = new Font("Segoe UI", 9.5F, FontStyle.Bold, GraphicsUnit.Point);
            openButton.ForeColor = Color.White;
            openButton.FillColor = Ui.Accent;
            openButton.HoverColor = Ui.AccentHover;
            openButton.DownColor = Ui.AccentDown;
            openButton.DisabledColor = Color.FromArgb(24, 44, 68);
            openButton.BorderColor = Color.FromArgb(0, 0, 0, 0);
            openButton.Radius = S(9);
            openButton.Location = new Point(S(332), S(344));
            openButton.Size = new Size(S(176), S(38));
            openButton.Visible = false;
            openButton.Enabled = false;
            openButton.Click += delegate
            {
                try
                {
                    Installer.LaunchApp(options);
                }
                catch (Exception ex)
                {
                    MessageBox.Show(this, "Não foi possível abrir o Resenha Code: " + ex.Message, "Resenha Code Setup", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
                Close();
            };
            Controls.Add(openButton);

            closeButton = new FlatButton();
            closeButton.Text = "Fechar";
            closeButton.Font = new Font("Segoe UI", 9.5F, FontStyle.Regular, GraphicsUnit.Point);
            closeButton.ForeColor = Ui.Text;
            closeButton.FillColor = Color.FromArgb(22, 27, 36);
            closeButton.HoverColor = Color.FromArgb(32, 40, 54);
            closeButton.DownColor = Color.FromArgb(18, 22, 30);
            closeButton.DisabledColor = Color.FromArgb(16, 20, 27);
            closeButton.BorderColor = Ui.PanelBorder;
            closeButton.Radius = S(9);
            closeButton.Location = new Point(S(520), S(344));
            closeButton.Size = new Size(S(96), S(38));
            closeButton.Enabled = false;
            closeButton.Click += delegate { Close(); };
            Controls.Add(closeButton);

            closeX = new FlatButton();
            closeX.Text = "×";
            closeX.Font = new Font("Segoe UI", 14F, FontStyle.Regular, GraphicsUnit.Point);
            closeX.ForeColor = Ui.Muted;
            closeX.FillColor = Color.FromArgb(0, 0, 0, 0);
            closeX.HoverColor = Color.FromArgb(27, 34, 48);
            closeX.DownColor = Color.FromArgb(18, 22, 30);
            closeX.DisabledColor = Color.FromArgb(0, 0, 0, 0);
            closeX.BorderColor = Color.FromArgb(0, 0, 0, 0);
            closeX.Radius = S(15);
            closeX.Location = new Point(S(586), S(20));
            closeX.Size = new Size(S(30), S(30));
            closeX.Click += delegate { Close(); };
            Controls.Add(closeX);

            EnableDrag(this);
            EnableDrag(titleLabel);
            EnableDrag(subLabel);
            EnableDrag(statusLabel);
            EnableDrag(percentLabel);
            EnableDrag(notesLabel);
            EnableDrag(badge);

            pulse = new System.Windows.Forms.Timer();
            pulse.Interval = 33;
            pulse.Tick += delegate
            {
                spin = (spin + 9f) % 360f;
                badge.Spin = spin;
                if (bar.Indeterminate) bar.Phase = ((Environment.TickCount & 0x7FFFFFFF) % 1400) / 1400f;
            };
            pulse.Start();
        }

        private int S(int value)
        {
            return (int)Math.Round(value * scale);
        }

        private void EnableDrag(Control control)
        {
            control.MouseDown += delegate(object sender, MouseEventArgs e)
            {
                if (e.Button != MouseButtons.Left) return;
                ReleaseCapture();
                SendMessage(Handle, 0x00A1, (IntPtr)0x0002, IntPtr.Zero);
            };
        }

        protected override void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            try
            {
                using (Icon exeIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
                {
                    if (exeIcon != null)
                    {
                        using (Bitmap raw = exeIcon.ToBitmap()) iconBitmap = new Bitmap(raw, new Size(S(42), S(42)));
                    }
                }
            }
            catch { iconBitmap = null; }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (pulse != null) { pulse.Stop(); pulse.Dispose(); pulse = null; }
                if (iconBitmap != null) { iconBitmap.Dispose(); iconBitmap = null; }
            }
            base.Dispose(disposing);
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            System.Threading.Tasks.Task.Factory.StartNew(delegate
            {
                try
                {
                    Installer.Run(options, Report);
                    success = true;
                }
                catch (Exception ex)
                {
                    errorMessage = ex.Message;
                }
                try { BeginInvoke(new Action(Finish)); } catch { }
            });
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!finished && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                return;
            }
            base.OnFormClosing(e);
        }

        private void Report(int percent, string text)
        {
            if (IsDisposed) return;
            try { BeginInvoke(new Action<int, string>(ApplyProgress), percent, text); } catch { }
        }

        private void ApplyProgress(int percent, string text)
        {
            if (IsDisposed) return;
            if (percent >= 0)
            {
                bar.Indeterminate = false;
                bar.Value = percent;
                percentLabel.Text = percent + "%";
                percentLabel.ForeColor = Ui.Text;
            }
            if (text == null) return;
            bool isNote = percent < 0 && (text.StartsWith("WARP:", StringComparison.Ordinal)
                || text.StartsWith("Atalhos:", StringComparison.Ordinal)
                || text.StartsWith("Registro:", StringComparison.Ordinal));
            if (isNote)
            {
                notes.Add(text);
                notesLabel.Text = string.Join("   ·   ", notes.ToArray());
                return;
            }
            statusLabel.Text = text;
        }

        private void Finish()
        {
            finished = true;
            if (pulse != null) pulse.Stop();
            closeButton.Enabled = true;
            if (success)
            {
                exitCode = 0;
                badge.State = 1;
                bar.Indeterminate = false;
                bar.Value = 100;
                percentLabel.Text = "100%";
                percentLabel.ForeColor = Ui.Success;
                statusLabel.Text = "Instalado com sucesso";
                if (notes.Count > 0) notesLabel.Text = string.Join("   ·   ", notes.ToArray());
                if (!options.NoLaunch)
                {
                    openButton.Visible = true;
                    openButton.Enabled = true;
                    openButton.Focus();
                }
            }
            else
            {
                exitCode = 1;
                badge.State = 2;
                bar.Indeterminate = false;
                percentLabel.Text = "";
                percentLabel.ForeColor = Ui.Danger;
                statusLabel.Text = "A instalação falhou";
                notesLabel.Text = errorMessage;
                notesLabel.ForeColor = Ui.Danger;
                MessageBox.Show(this, "A instalação falhou:\n\n" + errorMessage, "Resenha Code Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            // Borda da janela sem moldura.
            Ui.StrokeRound(g, new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f), S(14), Ui.PanelBorder, 1f);

            // Icone do executavel no canto superior esquerdo.
            if (iconBitmap != null)
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(iconBitmap, new Rectangle(S(28), S(24), S(42), S(42)));
            }

            // Pilula de versao ao lado do titulo.
            string version = "v" + Program.Version;
            using (Font pillFont = new Font("Segoe UI", 8.5F, FontStyle.Bold, GraphicsUnit.Point))
            {
                Size pillText = TextRenderer.MeasureText(g, version, pillFont, new Size(S(220), S(40)), TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
                float px = titleLabel.Right + S(12);
                float py = titleLabel.Top + (titleLabel.Height - (pillText.Height + S(8))) / 2f;
                RectangleF pill = new RectangleF(px, py, pillText.Width + S(16), pillText.Height + S(8));
                float radius = pill.Height / 2f;
                Ui.FillRound(g, pill, radius, Color.FromArgb(20, 44, 76));
                Ui.StrokeRound(g, pill, radius, Color.FromArgb(32, 74, 122), 1f);
                TextRenderer.DrawText(g, version, pillFont, Rectangle.Round(pill), Color.FromArgb(132, 190, 255),
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
            }

            // Separador do cabecalho.
            using (Pen sep = new Pen(Ui.PanelBorder, 1f))
            {
                g.DrawLine(sep, S(28), S(102), Width - S(28), S(102));
            }

            // Destino da instalacao.
            using (Font caption = new Font("Segoe UI", 7.5F, FontStyle.Bold, GraphicsUnit.Point))
            {
                TextRenderer.DrawText(g, "DESTINO", caption, new Point(S(30), S(116)), Ui.Muted, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
            }
            using (Font destFont = new Font("Segoe UI", 9.5F, FontStyle.Regular, GraphicsUnit.Point))
            {
                TextRenderer.DrawText(g, options.InstallDir, destFont, new Rectangle(S(30), S(134), S(580), S(22)), Ui.Text,
                    TextFormatFlags.EndEllipsis | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
            }

            // Cartao do progresso.
            RectangleF card = new RectangleF(S(24), S(168), S(592), S(104));
            Ui.FillRound(g, card, S(14), Ui.Panel);
            Ui.StrokeRound(g, card, S(14), Ui.PanelBorder, 1f);
        }
    }
}
