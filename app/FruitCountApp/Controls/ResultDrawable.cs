using FruitCountApp.Services;
using Microsoft.Maui.Graphics.Platform;
using IImage = Microsoft.Maui.Graphics.IImage;

namespace FruitCountApp.Controls;

/// <summary>
/// Vẽ ảnh và kết quả đếm: viền chấm quanh từng quả (cà rốt có viền theo hình củ), số thứ tự ghi trên quả,
/// màu theo mức chín — giống trang Phân tích của bản web.
/// </summary>
public sealed class ResultDrawable : IDrawable
{
	byte[]? _bytes;
	IImage? _image;

	/// <summary>
	/// Ảnh cần vẽ (byte của tệp JPG/PNG). Ảnh được giải mã ngay trong lúc vẽ vì trên Windows
	/// Maui.Graphics chỉ cho tạo ảnh khi đang vẽ.
	/// </summary>
	public byte[]? ImageBytes
	{
		get => _bytes;
		set
		{
			_bytes = value;
			_image?.Dispose();
			_image = null;
		}
	}

	public AnalyzeResult? Result { get; set; }

	/// <summary>Cạnh nhỏ nhất (điểm màn hình) để quả được ghi số luôn; nhỏ hơn thì chạm vào mới hiện số.</summary>
	public const float MinBadgeSide = 18f;

	/// <summary>Có quả nào quá nhỏ nên chưa ghi số không (lần vẽ gần nhất).</summary>
	public bool HiddenBadges { get; private set; }

	/// <summary>Quả đang chọn (sáng lên), null = không chọn.</summary>
	public int? Selected { get; set; }

	// vùng vẽ ảnh lần gần nhất, để đổi toạ độ chạm → toạ độ ảnh
	RectF _imageRect;
	float _scale = 1;

	public void Draw(ICanvas canvas, RectF dirtyRect)
	{
		canvas.FillColor = Color.FromArgb("#0D130F");
		canvas.FillRectangle(dirtyRect);
		var image = LoadImage();
		if (image is null)
			return;

		float iw = image.Width, ih = image.Height;
		if (iw <= 0 || ih <= 0)
			return;
		var s = Math.Min(dirtyRect.Width / iw, dirtyRect.Height / ih);
		var w = iw * s;
		var h = ih * s;
		_imageRect = new RectF(dirtyRect.X + (dirtyRect.Width - w) / 2, dirtyRect.Y + (dirtyRect.Height - h) / 2, w, h);
		canvas.DrawImage(image, _imageRect.X, _imageRect.Y, w, h);

		var r = Result;
		if (r is null || r.Width <= 0)
			return;
		_scale = w / r.Width; // toạ độ máy chủ trả theo ảnh đã gửi lên
		PointF P(PointF p) => new(_imageRect.X + p.X * _scale, _imageRect.Y + p.Y * _scale);

		var order = Numbering(r.Items);
		HiddenBadges = r.Items.Any(d => Math.Min(d.Box.Width, d.Box.Height) * _scale < MinBadgeSide);
		foreach (var d in r.Items)
		{
			var hot = Selected == d.Id;
			var col = Fruit.ColorOf(d.Ripeness);
			var path = new PathF();
			if (d.Poly is { Count: >= 3 } poly)
			{
				SmoothClosed(path, poly.Select(P).ToList());
			}
			else
			{
				var a = P(new PointF(d.Box.Left, d.Box.Top));
				var b = P(new PointF(d.Box.Right, d.Box.Bottom));
				var rad = Math.Min(b.X - a.X, b.Y - a.Y) / 2;
				path.AppendRoundedRectangle(new RectF(a.X, a.Y, b.X - a.X, b.Y - a.Y), Math.Max(2, Math.Min(rad, 18)));
			}

			// nền mờ, viền tối làm nền, rồi viền chấm màu mức chín
			canvas.FillColor = col.WithAlpha(hot ? 0.28f : 0.12f);
			canvas.FillPath(path);
			canvas.StrokeDashPattern = null;
			canvas.StrokeLineCap = LineCap.Round;
			canvas.StrokeLineJoin = LineJoin.Round;
			canvas.StrokeColor = Colors.Black.WithAlpha(0.55f);
			canvas.StrokeSize = 4.6f;
			canvas.DrawPath(path);
			canvas.StrokeColor = hot ? Colors.White : col;
			canvas.StrokeSize = 2.4f;
			canvas.StrokeDashPattern = new[] { 0.9f, 2.2f };
			canvas.DrawPath(path);
			canvas.StrokeDashPattern = null;

			// số thứ tự ghi ngay trên quả; quả quá nhỏ trên màn hình (ảnh rất nhiều quả) thì chỉ hiện số khi chạm vào
			var onScreen = Math.Min(d.Box.Width, d.Box.Height) * _scale;
			if (!hot && onScreen < MinBadgeSide)
				continue;
			var c = P(d.Poly is { Count: >= 3 } pl ? Centroid(pl) : new PointF(d.Box.Center.X, d.Box.Center.Y));
			var label = order.TryGetValue(d.Id, out var n) ? n.ToString() : d.Id.ToString();
			var rr = hot ? 12f : Math.Clamp(onScreen * 0.3f, 8f, 11f);
			if (label.Length > 1)
				rr += label.Length > 2 ? 3f : 1.5f;
			canvas.FillColor = hot ? Colors.White : col;
			canvas.FillCircle(c.X, c.Y, rr);
			canvas.StrokeColor = hot ? col : Colors.White;
			canvas.StrokeSize = 1.6f;
			canvas.DrawCircle(c.X, c.Y, rr);
			canvas.FontColor = hot ? Colors.Black : Colors.White;
			canvas.FontSize = Math.Clamp(rr * 0.95f, 9f, 12f);
			canvas.Font = Microsoft.Maui.Graphics.Font.DefaultBold;
			canvas.DrawString(label, c.X - 16, c.Y - 9, 32, 18, HorizontalAlignment.Center, VerticalAlignment.Center);
		}
	}

	IImage? LoadImage()
	{
		if (_image is not null || _bytes is null)
			return _image;
		try
		{
			var img = PlatformImage.FromStream(new MemoryStream(_bytes));
#if ANDROID
			// ảnh điện thoại 12–50 MP: thu nhỏ để vẽ cho nhẹ (toạ độ kết quả vẫn quy đổi theo kích thước gốc)
			if (Math.Max(img.Width, img.Height) > 2200)
				img = img.Downsize(2200, true);
#endif
			_image = img;
		}
		catch (Exception ex)
		{
			System.Diagnostics.Debug.WriteLine($"[FruitCount] Không đọc được ảnh: {ex.Message}");
			_bytes = null;
		}
		return _image;
	}

	/// <summary>Đánh số trái → phải, trên → dưới (như bản web).</summary>
	public static Dictionary<int, int> Numbering(IEnumerable<Detection> items)
	{
		var list = items.ToList();
		var rowH = list.Count > 0 ? Math.Max(1f, list.Average(d => d.Box.Height)) * 0.6f : 1f;
		var sorted = list
			.OrderBy(d => (int)(d.Box.Center.Y / rowH))
			.ThenBy(d => d.Box.Center.X)
			.ToList();
		var map = new Dictionary<int, int>();
		for (var i = 0; i < sorted.Count; i++)
			map[sorted[i].Id] = i + 1;
		return map;
	}

	/// <summary>Đổi điểm chạm trên màn hình → quả bị chạm (null nếu không trúng quả nào).</summary>
	public int? HitTest(PointF screen)
	{
		var r = Result;
		if (r is null || _scale <= 0)
			return null;
		var x = (screen.X - _imageRect.X) / _scale;
		var y = (screen.Y - _imageRect.Y) / _scale;
		Detection? best = null;
		foreach (var d in r.Items)
		{
			var inside = d.Poly is { Count: >= 3 } poly ? Inside(poly, x, y) : d.Box.Contains(x, y);
			if (inside && (best is null || d.Box.Width * d.Box.Height < best.Box.Width * best.Box.Height))
				best = d;
		}
		return best?.Id;
	}

	static bool Inside(IReadOnlyList<PointF> poly, float x, float y)
	{
		var on = false;
		for (int i = 0, j = poly.Count - 1; i < poly.Count; j = i++)
		{
			var (x0, y0, x1, y1) = (poly[j].X, poly[j].Y, poly[i].X, poly[i].Y);
			if ((y0 > y) != (y1 > y) && x < x0 + (y - y0) * (x1 - x0) / (y1 - y0))
				on = !on;
		}
		return on;
	}

	static PointF Centroid(IReadOnlyList<PointF> p)
	{
		double a = 0, cx = 0, cy = 0;
		for (int i = 0, j = p.Count - 1; i < p.Count; j = i++)
		{
			double f = p[j].X * p[i].Y - p[i].X * p[j].Y;
			a += f;
			cx += (p[j].X + p[i].X) * f;
			cy += (p[j].Y + p[i].Y) * f;
		}
		if (Math.Abs(a) < 1e-6)
			return new PointF(p.Average(q => q.X), p.Average(q => q.Y));
		return new PointF((float)(cx / (3 * a)), (float)(cy / (3 * a)));
	}

	/// <summary>Đường cong kín đi qua trung điểm các cạnh — mép mềm, không gãy góc (giống bản web).</summary>
	static void SmoothClosed(PathF path, IReadOnlyList<PointF> q)
	{
		var n = q.Count;
		static PointF Mid(PointF a, PointF b) => new((a.X + b.X) / 2, (a.Y + b.Y) / 2);
		path.MoveTo(Mid(q[n - 1], q[0]));
		for (var i = 0; i < n; i++)
			path.QuadTo(q[i], Mid(q[i], q[(i + 1) % n]));
		path.Close();
	}
}
