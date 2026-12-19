using System.Collections.Concurrent;
using System.Text;
using System.Text.Json.Nodes;

namespace FruitCountApp.Services;

public sealed record HostReply(int Status, string Mime, Stream Body);

/// <summary>
/// "Máy chủ" nhỏ bên trong app (dùng trên Android):
/// • phục vụ giao diện web FruitCount đã đóng gói trong app ở địa chỉ https://appassets.androidplatform.net/
///   (địa chỉ https nên web được dùng camera, GPS như trên trình duyệt);
/// • vài lệnh riêng của app ở /__native/… (lưu tệp tải xuống, lấy ảnh được chia sẻ sang app).
/// Trên Windows, WebView2 đọc thẳng thư mục wwwroot (xem Platforms/Windows/WebSetup.cs).
/// </summary>
public static class NativeHost
{
	public const string AndroidHost = "appassets.androidplatform.net";
	public const string WindowsHost = "app.fruitcount.example";

	static bool IsWindows => DeviceInfo.Current.Platform == DevicePlatform.WinUI;

	public static string Origin => IsWindows ? $"https://{WindowsHost}" : $"https://{AndroidHost}";

	/// <summary>Địa chỉ mở web, kèm địa chỉ máy chủ phân tích để web tự lưu vào Cài đặt.</summary>
	public static string StartUrl(string api)
	{
		var url = $"{Origin}/index.html?app={(IsWindows ? "windows" : "android")}";
		if (!string.IsNullOrEmpty(api))
			url += "&api=" + Uri.EscapeDataString(api);
		return url;
	}

	public static bool IsAppUrl(string? url) =>
		Uri.TryCreate(url, UriKind.Absolute, out var u) &&
		(u.Host.Equals(AndroidHost, StringComparison.OrdinalIgnoreCase) || u.Host.Equals(WindowsHost, StringComparison.OrdinalIgnoreCase));

	public static HostReply Handle(string path, Func<string, string?> query)
	{
		try
		{
			if (path.StartsWith("/__native/", StringComparison.Ordinal))
				return Native(path["/__native/".Length..], query);
			if (path.StartsWith("/api/", StringComparison.Ordinal))
				return Json(503, new JsonObject
				{
					["detail"] = "Chưa kết nối máy chủ phân tích. Bấm nút quay lại để về trang đầu của app, rồi chọn “Tìm máy chủ”.",
				});
			return Asset(path);
		}
		catch (Exception ex)
		{
			return Text(500, ex.Message);
		}
	}

	static HostReply Asset(string path)
	{
		if (path is "" or "/")
			path = "/index.html";
		var rel = path.TrimStart('/');
		if (rel.Split('/').Any(s => s == ".."))
			return Text(403, "Không được phép.");
		try
		{
			var stream = FileSystem.OpenAppPackageFileAsync("wwwroot/" + rel).GetAwaiter().GetResult();
			return new HostReply(200, MimeOf(rel), stream);
		}
		catch (Exception)
		{
			return Text(404, "Không có tệp: " + rel);
		}
	}

	// ---------- lệnh của app ----------
	static readonly ConcurrentDictionary<string, ConcurrentDictionary<int, byte[]>> Uploads = new();
	const long MaxUpload = 150L * 1024 * 1024;

	static HostReply Native(string action, Func<string, string?> q)
	{
		switch (action)
		{
			case "info":
				return Json(200, new JsonObject
				{
					["app"] = "FruitCount",
					["platform"] = DeviceInfo.Current.Platform.ToString(),
					["version"] = AppInfo.Current.VersionString,
					["server"] = Server.Url,
				});

			case "inbox":
			{
				var arr = new JsonArray();
				foreach (var item in SharedInbox.TakePending())
					arr.Add(new JsonObject { ["id"] = item.Id, ["name"] = item.Name, ["mime"] = item.Mime });
				return Json(200, arr);
			}

			case "chunk":
			{
				// Tệp tải xuống được web gửi thành nhiều mẩu base64 nhỏ qua địa chỉ (WebView không cho app đọc thân yêu cầu POST)
				var id = q("id") ?? "";
				if (id.Length is 0 or > 40 || !int.TryParse(q("i"), out var index))
					return Text(400, "Thiếu id hoặc i.");
				var bytes = FromBase64Url(q("d") ?? "");
				var parts = Uploads.GetOrAdd(id, _ => new ConcurrentDictionary<int, byte[]>());
				parts[index] = bytes;
				if (parts.Values.Sum(b => (long)b.Length) > MaxUpload)
				{
					Uploads.TryRemove(id, out _);
					return Text(413, "Tệp quá lớn.");
				}
				return Json(200, new JsonObject { ["ok"] = true });
			}

			case "save":
			{
				var id = q("id") ?? "";
				if (!Uploads.TryRemove(id, out var parts))
					return Text(400, "Không có dữ liệu tệp.");
				using var ms = new MemoryStream();
				foreach (var key in parts.Keys.OrderBy(k => k))
					ms.Write(parts[key]);
				var where = FileSaver.Save(ms.ToArray(), q("name") ?? "fruitcount", q("mime") ?? "application/octet-stream");
				return Json(200, new JsonObject { ["ok"] = true, ["where"] = where });
			}
		}

		if (action.StartsWith("shared/", StringComparison.Ordinal))
		{
			var item = SharedInbox.Get(action["shared/".Length..]);
			if (item is null || !File.Exists(item.Path))
				return Text(404, "Tệp chia sẻ không còn.");
			return new HostReply(200, item.Mime, File.OpenRead(item.Path));
		}

		return Text(404, "Không có lệnh: " + action);
	}

	// ---------- tiện ích ----------
	static byte[] FromBase64Url(string s)
	{
		var b = s.Replace('-', '+').Replace('_', '/');
		switch (b.Length % 4)
		{
			case 2: b += "=="; break;
			case 3: b += "="; break;
		}
		return Convert.FromBase64String(b);
	}

	static HostReply Json(int status, JsonNode node) =>
		new(status, "application/json", new MemoryStream(Encoding.UTF8.GetBytes(node.ToJsonString())));

	static HostReply Text(int status, string text) =>
		new(status, "text/plain", new MemoryStream(Encoding.UTF8.GetBytes(text)));

	public static bool IsText(string mime) =>
		mime.StartsWith("text/", StringComparison.Ordinal) || mime is "application/json" or "image/svg+xml";

	public static string MimeOf(string path) => Path.GetExtension(path).ToLowerInvariant() switch
	{
		".html" or ".htm" => "text/html",
		".js" or ".mjs" => "text/javascript",
		".css" => "text/css",
		".json" or ".map" or ".webmanifest" => "application/json",
		".svg" => "image/svg+xml",
		".png" => "image/png",
		".jpg" or ".jpeg" => "image/jpeg",
		".webp" => "image/webp",
		".gif" => "image/gif",
		".ico" => "image/x-icon",
		".woff2" => "font/woff2",
		".woff" => "font/woff",
		".ttf" => "font/ttf",
		".mp4" => "video/mp4",
		".webm" => "video/webm",
		".txt" => "text/plain",
		".wasm" => "application/wasm",
		_ => "application/octet-stream",
	};
}
