// Interface do instalador do Resenha Code — visual inspirado no iOS (Ajustes do iPhone):
// fundo claro agrupado, cartões brancos arredondados, azul de sistema, tipografia Segoe UI
// e barra de progresso fina. Compilado junto de ResenhaCodeSetup.cs pelo csc.exe do
// .NET Framework 4.x (C# 5). Sem dependências externas.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace ResenhaSetup
{
    // Paleta e primitivas de desenho compartilhadas pela janela do instalador (iOS light).
    internal static class Ui
    {
        public static readonly Color Bg = Color.FromArgb(242, 242, 247);
        public static readonly Color Card = Color.FromArgb(255, 255, 255);
        public static readonly Color Border = Color.FromArgb(209, 209, 214);
        public static readonly Color Separator = Color.FromArgb(229, 229, 234);
        public static readonly Color Text = Color.FromArgb(0, 0, 0);
        public static readonly Color Muted = Color.FromArgb(99, 99, 102);
        public static readonly Color Faint = Color.FromArgb(174, 174, 178);
        public static readonly Color Blue = Color.FromArgb(0, 122, 255);
        public static readonly Color BlueHover = Color.FromArgb(26, 140, 255);
        public static readonly Color BlueDown = Color.FromArgb(0, 98, 204);
        public static readonly Color BlueSoft = Color.FromArgb(230, 242, 255);
        public static readonly Color Green = Color.FromArgb(52, 199, 89);
        public static readonly Color Red = Color.FromArgb(255, 59, 48);
        public static readonly Color Orange = Color.FromArgb(255, 149, 0);
        public static readonly Color Track = Color.FromArgb(229, 229, 234);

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

        public static void DrawCard(Graphics g, RectangleF r, float radius)
        {
            FillRound(g, r, radius, Card);
            StrokeRound(g, new RectangleF(r.X, r.Y, r.Width, r.Height), radius, Color.FromArgb(10, 0, 0, 0), 1f);
        }
    }

    // Botão com cantos arredondados, chapado e com estados hover/down/disabled.
    internal sealed class FlatButton : Button
    {
        public Color FillColor = Color.White;
        public Color HoverColor = Color.FromArgb(245, 245, 247);
        public Color DownColor = Color.FromArgb(232, 232, 237);
        public Color DisabledColor = Color.FromArgb(236, 236, 240);
        public Color BorderColor = Color.FromArgb(0, 0, 0, 0);
        public Color TextColor = Ui.Blue;
        public Color DisabledTextColor = Ui.Faint;
        public bool SoftPress = false;
        public int Radius = 16;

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
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;

            RectangleF rect = new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f);
            if (SoftPress && down && Enabled)
            {
                float inset = 1.5f;
                rect = new RectangleF(rect.X + inset, rect.Y + inset, rect.Width - inset * 2f, rect.Height - inset * 2f);
            }

            Color fill;
            Color fore;
            if (!Enabled)
            {
                fill = DisabledColor;
                fore = DisabledTextColor;
            }
            else
            {
                fill = down ? DownColor : (hover ? HoverColor : FillColor);
                fore = TextColor;
            }

            if (fill.A > 0) Ui.FillRound(g, rect, Radius, fill);
            if (BorderColor.A != 0) Ui.StrokeRound(g, rect, Radius, BorderColor, 1f);
            if (Focused && ShowFocusCues) Ui.StrokeRound(g, rect, Radius, Ui.Blue, 2f);

            TextFormatFlags flags = TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter
                | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding;
            TextRenderer.DrawText(g, Text, Font, new Rectangle(0, 0, Width, Height), fore, flags);
        }
    }

    // Barra de progresso fina, azul de sistema, com modo indeterminado deslizante.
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

            float h = Math.Max(6f, Height * 0.75f);
            RectangleF track = new RectangleF(0f, (Height - h) / 2f, Width, h);
            float radius = h / 2f;
            Ui.FillRound(g, track, radius, Ui.Track);
            if (!indeterminate && value <= 0) return;

            using (GraphicsPath clip = Ui.RoundRect(track, radius))
            using (LinearGradientBrush brush = new LinearGradientBrush(
                new RectangleF(0f, track.Y, Width, track.Height),
                Ui.Blue, Color.FromArgb(90, 200, 250), 0f))
            {
                g.SetClip(clip, CombineMode.Intersect);
                if (indeterminate)
                {
                    float seg = Math.Max(Width * 0.30f, 48f);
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

    // Selo de estado: 0 = trabalhando (anel girando), 1 = concluído (verde), 2 = falha (vermelho).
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

            if (state == 0)
            {
                float stroke = Math.Max(2.5f, w * 0.095f);
                float d = w * 0.82f;
                RectangleF ring = new RectangleF((w - d) / 2f, (h - d) / 2f, d, d);
                using (Pen track = new Pen(Ui.Track, stroke)) g.DrawEllipse(track, ring);
                using (Pen arc = new Pen(Ui.Blue, stroke))
                {
                    arc.StartCap = LineCap.Round;
                    arc.EndCap = LineCap.Round;
                    g.DrawArc(arc, ring, spin, 115f);
                }
                return;
            }

            Color color = state == 1 ? Ui.Green : Ui.Red;
            using (SolidBrush disc = new SolidBrush(color)) g.FillEllipse(disc, 1f, 1f, w - 2f, h - 2f);
            using (Pen mark = new Pen(Color.White, Math.Max(2.2f, w * 0.085f)))
            {
                mark.StartCap = LineCap.Round;
                mark.EndCap = LineCap.Round;
                float cx = w / 2f, cy = h / 2f;
                if (state == 1)
                {
                    PointF[] pts = new PointF[]
                    {
                        new PointF(cx - w * 0.17f, cy + h * 0.01f),
                        new PointF(cx - w * 0.04f, cy + h * 0.14f),
                        new PointF(cx + w * 0.18f, cy - h * 0.12f)
                    };
                    g.DrawLines(mark, pts);
                }
                else
                {
                    g.DrawLine(mark, cx - w * 0.13f, cy - h * 0.13f, cx + w * 0.13f, cy + h * 0.13f);
                    g.DrawLine(mark, cx + w * 0.13f, cy - h * 0.13f, cx - w * 0.13f, cy + h * 0.13f);
                }
            }
        }
    }

    // Janela do instalador: tema claro do iOS, arrasta pelo fundo, instala ao abrir.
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

            Text = "Instalador do Resenha Code";
            Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            FormBorderStyle = FormBorderStyle.None;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = new Size(S(520), S(620));
            BackColor = Ui.Bg;
            ForeColor = Ui.Text;
            KeyPreview = true;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);

            using (GraphicsPath region = Ui.RoundRect(new RectangleF(0f, 0f, ClientSize.Width, ClientSize.Height), S(28)))
            {
                Region = new Region(region);
            }

            titleLabel = new Label();
            titleLabel.Text = "Resenha Code";
            titleLabel.Font = new Font("Segoe UI", 22F, FontStyle.Bold, GraphicsUnit.Point);
            titleLabel.ForeColor = Ui.Text;
            titleLabel.BackColor = Color.Transparent;
            titleLabel.AutoSize = false;
            titleLabel.TextAlign = ContentAlignment.MiddleCenter;
            titleLabel.Location = new Point(0, S(140));
            titleLabel.Size = new Size(S(520), S(38));
            Controls.Add(titleLabel);

            subLabel = new Label();
            subLabel.Text = "Instalador para Windows";
            subLabel.Font = new Font("Segoe UI", 11F, FontStyle.Regular, GraphicsUnit.Point);
            subLabel.ForeColor = Ui.Muted;
            subLabel.BackColor = Color.Transparent;
            subLabel.AutoSize = false;
            subLabel.TextAlign = ContentAlignment.MiddleCenter;
            subLabel.Location = new Point(0, S(180));
            subLabel.Size = new Size(S(520), S(20));
            Controls.Add(subLabel);

            badge = new StatusBadge();
            badge.Location = new Point(S(42), S(354));
            badge.Size = new Size(S(30), S(30));
            Controls.Add(badge);

            statusLabel = new Label();
            statusLabel.Text = "Preparando a instalação…";
            statusLabel.Font = new Font("Segoe UI", 12F, FontStyle.Bold, GraphicsUnit.Point);
            statusLabel.ForeColor = Ui.Text;
            statusLabel.BackColor = Color.Transparent;
            statusLabel.AutoEllipsis = true;
            statusLabel.AutoSize = false;
            statusLabel.Location = new Point(S(82), S(355));
            statusLabel.Size = new Size(S(300), S(28));
            Controls.Add(statusLabel);

            percentLabel = new Label();
            percentLabel.Text = "0%";
            percentLabel.Font = new Font("Segoe UI", 12F, FontStyle.Bold, GraphicsUnit.Point);
            percentLabel.ForeColor = Ui.Muted;
            percentLabel.BackColor = Color.Transparent;
            percentLabel.TextAlign = ContentAlignment.MiddleRight;
            percentLabel.AutoSize = false;
            percentLabel.Location = new Point(S(386), S(355));
            percentLabel.Size = new Size(S(92), S(28));
            Controls.Add(percentLabel);

            bar = new SlimBar();
            bar.Location = new Point(S(42), S(398));
            bar.Size = new Size(S(436), S(14));
            Controls.Add(bar);

            notesLabel = new Label();
            notesLabel.Text = "";
            notesLabel.Font = new Font("Segoe UI", 9.5F, FontStyle.Regular, GraphicsUnit.Point);
            notesLabel.ForeColor = Ui.Muted;
            notesLabel.BackColor = Color.Transparent;
            notesLabel.AutoEllipsis = true;
            notesLabel.AutoSize = false;
            notesLabel.Location = new Point(S(42), S(420));
            notesLabel.Size = new Size(S(436), S(34));
            Controls.Add(notesLabel);

            openButton = new FlatButton();
            openButton.Text = "Abrir o Resenha Code";
            openButton.Font = new Font("Segoe UI", 12F, FontStyle.Bold, GraphicsUnit.Point);
            openButton.ForeColor = Color.White;
            openButton.TextColor = Color.White;
            openButton.FillColor = Ui.Blue;
            openButton.HoverColor = Ui.BlueHover;
            openButton.DownColor = Ui.BlueDown;
            openButton.DisabledColor = Color.FromArgb(160, 200, 245);
            openButton.DisabledTextColor = Color.White;
            openButton.BorderColor = Color.FromArgb(0, 0, 0, 0);
            openButton.SoftPress = true;
            openButton.Radius = S(16);
            openButton.Location = new Point(S(24), S(494));
            openButton.Size = new Size(S(472), S(52));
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
                    MessageBox.Show(this, "Não foi possível abrir o Resenha Code: " + ex.Message, "Resenha Code", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
                Close();
            };
            Controls.Add(openButton);

            closeButton = new FlatButton();
            closeButton.Text = "Fechar";
            closeButton.Font = new Font("Segoe UI", 11.5F, FontStyle.Regular, GraphicsUnit.Point);
            closeButton.ForeColor = Ui.Blue;
            closeButton.TextColor = Ui.Blue;
            closeButton.DisabledTextColor = Ui.Faint;
            closeButton.FillColor = Color.FromArgb(0, 0, 0, 0);
            closeButton.HoverColor = Color.FromArgb(18, 0, 122, 255);
            closeButton.DownColor = Color.FromArgb(34, 0, 122, 255);
            closeButton.DisabledColor = Color.FromArgb(0, 0, 0, 0);
            closeButton.BorderColor = Color.FromArgb(0, 0, 0, 0);
            closeButton.Radius = S(14);
            closeButton.Location = new Point(S(24), S(556));
            closeButton.Size = new Size(S(472), S(44));
            closeButton.Enabled = false;
            closeButton.Click += delegate { Close(); };
            Controls.Add(closeButton);

            closeX = new FlatButton();
            closeX.Text = "×";
            closeX.Font = new Font("Segoe UI", 13F, FontStyle.Regular, GraphicsUnit.Point);
            closeX.ForeColor = Ui.Muted;
            closeX.TextColor = Ui.Muted;
            closeX.DisabledTextColor = Ui.Faint;
            closeX.FillColor = Color.FromArgb(226, 226, 231);
            closeX.HoverColor = Color.FromArgb(214, 214, 220);
            closeX.DownColor = Color.FromArgb(200, 200, 206);
            closeX.DisabledColor = Color.FromArgb(226, 226, 231);
            closeX.BorderColor = Color.FromArgb(0, 0, 0, 0);
            closeX.Radius = S(16);
            closeX.Location = new Point(S(470), S(18));
            closeX.Size = new Size(S(32), S(32));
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
                        using (Bitmap raw = exeIcon.ToBitmap()) iconBitmap = new Bitmap(raw, new Size(S(88), S(88)));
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
                percentLabel.ForeColor = Ui.Blue;
            }
            if (text == null) return;
            bool isNote = percent < 0 && (text.StartsWith("WARP:", StringComparison.Ordinal)
                || text.StartsWith("Atalhos:", StringComparison.Ordinal)
                || text.StartsWith("Registro:", StringComparison.Ordinal));
            if (isNote)
            {
                notes.Add(text);
                notesLabel.Text = string.Join("  ·  ", notes.ToArray());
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
                percentLabel.ForeColor = Ui.Green;
                statusLabel.Text = "Instalado com sucesso";
                if (notes.Count > 0) notesLabel.Text = string.Join("  ·  ", notes.ToArray());
                else notesLabel.Text = "O Resenha Code já pode ser aberto.";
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
                percentLabel.ForeColor = Ui.Red;
                statusLabel.Text = "A instalação falhou";
                notesLabel.Text = errorMessage;
                notesLabel.ForeColor = Ui.Red;
                MessageBox.Show(this, "A instalação falhou:\n\n" + errorMessage, "Resenha Code", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            // Borda da janela sem moldura.
            Ui.StrokeRound(g, new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f), S(28), Ui.Border, 1f);

            // Ícone do executável em quadrado arredondado.
            if (iconBitmap != null)
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                RectangleF iconRect = new RectangleF(S(216), S(40), S(88), S(88));
                using (GraphicsPath clip = Ui.RoundRect(iconRect, S(21)))
                {
                    g.SetClip(clip, CombineMode.Intersect);
                    g.DrawImage(iconBitmap, iconRect);
                    g.ResetClip();
                }
                Ui.StrokeRound(g, iconRect, S(21), Color.FromArgb(18, 0, 0, 0), 1f);
            }

            // Pílula de versão sob o subtítulo.
            string version = "Versão " + Program.Version;
            using (Font pillFont = new Font("Segoe UI", 10F, FontStyle.Bold, GraphicsUnit.Point))
            {
                Size pillText = TextRenderer.MeasureText(g, version, pillFont, new Size(S(240), S(40)), TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
                float pw = pillText.Width + S(28);
                float ph = pillText.Height + S(10);
                RectangleF pill = new RectangleF((Width - pw) / 2f, S(204), pw, ph);
                float radius = pill.Height / 2f;
                Ui.FillRound(g, pill, radius, Ui.BlueSoft);
                TextRenderer.DrawText(g, version, pillFont, Rectangle.Round(pill), Ui.Blue,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
            }

            // Cartão de destino.
            RectangleF destCard = new RectangleF(S(24), S(252), S(472), S(76));
            Ui.DrawCard(g, destCard, S(16));
            using (Font caption = new Font("Segoe UI", 8.5F, FontStyle.Bold, GraphicsUnit.Point))
            {
                TextRenderer.DrawText(g, "DESTINO DA INSTALAÇÃO", caption, new Point(S(42), S(264)), Ui.Muted, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
            }
            using (Font destFont = new Font("Segoe UI", 10.5F, FontStyle.Regular, GraphicsUnit.Point))
            {
                Rectangle destRect = new Rectangle(S(42), S(284), S(436), S(26));
                TextRenderer.DrawText(g, options.InstallDir, destFont, destRect, Ui.Text,
                    TextFormatFlags.EndEllipsis | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
            }

            // Cartão de progresso.
            RectangleF card = new RectangleF(S(24), S(340), S(472), S(120));
            Ui.DrawCard(g, card, S(16));
        }
    }
}
