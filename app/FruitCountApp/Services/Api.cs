using System.Net.Http.Headers;
using System.Text.Json.Nodes;

namespace FruitCountApp.Services;

public sealed class Detection
{
	public int Id { get; init; }
	public RectF Box { get; init; }
	public float Conf { get; init; }
	public string Crop { get; init; } = "";
	public string Ripeness { get; init; } = "";
	public IReadOnlyList<PointF>? Poly { get; init; }
}

public sealed class AnalyzeResult
{
	public int Width { get; init; }
	public int Height { get; init; }
	public long Ms { get; init; }
	public string Model { get; init; } = "";
	public List<Detection> Items { get; init; } = new();
}

/// <summary>Gọi máy chủ phân tích FruitCount (cùng API với bản web).</summary>
public static class Api
{
	static readonly HttpClient Http = new() { Timeout = TimeSpan.FromMinutes(4) };

	public static async Task<AnalyzeResult> AnalyzeImageAsync(string server, string filePath, string crop, CancellationToken ct = default)
	{
		if (string.IsNullOrEmpty(server))
			throw new InvalidOperationException("Chưa kết nối máy chủ phân tích.");

		await using var file = File.OpenRead(filePath);
		using var form = new MultipartFormDataContent();
		var content = new StreamContent(file);
		content.Headers.ContentType = new MediaTypeHeaderValue(SharedInbox.MimeFromName(filePath) is var m && m.StartsWith("image/", StringComparison.Ordinal) ? m : "image/jpeg");
		form.Add(content, "file", Path.GetFileName(filePath));
		// giống bản web: ngưỡng tự động, tự cắt ô khi quả nhỏ, ảnh 1280 px
		form.Add(new StringContent("auto"), "conf");
		form.Add(new StringContent("auto"), "tiled");
		form.Add(new StringContent("1280"), "imgsz");
		form.Add(new StringContent(string.IsNullOrEmpty(crop) ? "auto" : crop), "crop");

		HttpResponseMessage res;
		try
		{
			res = await Http.PostAsync(server + "/api/analyze/image", form, ct);
		}
		catch (HttpRequestException)
		{
			throw new InvalidOperationException($"Không kết nối được máy chủ {server}. Kiểm tra laptop đã chạy chay_api_cho_app.bat và cùng mạng Wi-Fi.");
		}
		catch (TaskCanceledException) when (!ct.IsCancellationRequested)
		{
			throw new InvalidOperationException("Máy chủ phân tích quá lâu không trả lời.");
		}

		using (res)
		{
			var text = await res.Content.ReadAsStringAsync(ct);
			JsonNode? json = null;
			try
			{
				json = JsonNode.Parse(text);
			}
			catch
			{
			}
			if (!res.IsSuccessStatusCode)
			{
				var detail = json?["detail"] is JsonValue dv && dv.TryGetValue<string>(out var s) ? s : null;
				throw new InvalidOperationException(detail ?? $"Máy chủ trả lỗi {(int)res.StatusCode}.");
			}
			return Parse(json as JsonObject ?? throw new InvalidOperationException("Máy chủ trả kết quả không đọc được."));
		}
	}

	static AnalyzeResult Parse(JsonObject o)
	{
		var items = new List<Detection>();
		if (o["detections"] is JsonArray arr)
		{
			foreach (var n in arr)
			{
				if (n is not JsonObject d || d["box"] is not JsonArray b || b.Count < 4)
					continue;
				List<PointF>? poly = null;
				if (d["poly"] is JsonArray pa && pa.Count >= 3)
				{
					poly = new List<PointF>(pa.Count);
					foreach (var p in pa)
						if (p is JsonArray xy && xy.Count >= 2)
							poly.Add(new PointF(F(xy[0]), F(xy[1])));
				}
				float x1 = F(b[0]), y1 = F(b[1]), x2 = F(b[2]), y2 = F(b[3]);
				items.Add(new Detection
				{
					Id = items.Count + 1,
					Box = new RectF(x1, y1, x2 - x1, y2 - y1),
					Conf = F(d["conf"]),
					Crop = d["crop"]?.ToString() ?? "",
					Ripeness = d["ripeness"]?.ToString() ?? "",
					Poly = poly is { Count: >= 3 } ? poly : null,
				});
			}
		}
		return new AnalyzeResult
		{
			Width = (int)F(o["width"]),
			Height = (int)F(o["height"]),
			Ms = (long)F(o["ms"]),
			Model = o["model"]?.ToString() ?? "",
			Items = items,
		};
	}

	static float F(JsonNode? n)
	{
		if (n is JsonValue v)
		{
			if (v.TryGetValue<double>(out var d))
				return (float)d;
			if (v.TryGetValue<string>(out var s) && double.TryParse(s, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out d))
				return (float)d;
		}
		return 0f;
	}
}
