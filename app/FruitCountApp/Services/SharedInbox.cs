namespace FruitCountApp.Services;

/// <summary>
/// Hộp chờ: ảnh / video được "Chia sẻ" sang app (từ Thư viện ảnh…) hoặc gửi từ trang Đếm nhanh.
/// Trang web FruitCount lấy các tệp này cho vào hàng chờ phân tích.
/// </summary>
public static class SharedInbox
{
	public sealed record Item(string Id, string Path, string Name, string Mime);
	public sealed record NewFile(string Path, string Name, string Mime);

	static readonly object Gate = new();
	static readonly List<Item> Pending = new();
	static readonly Dictionary<string, Item> All = new();

	/// <summary>Có tệp mới (có thể gọi từ luồng nền).</summary>
	public static event Action? Arrived;

	public static bool HasPending
	{
		get { lock (Gate) return Pending.Count > 0; }
	}

	public static void Add(string path, string name, string mime) => AddMany(new[] { new NewFile(path, name, mime) });

	public static void AddMany(IEnumerable<NewFile> files)
	{
		lock (Gate)
		{
			foreach (var f in files)
			{
				var item = new Item(Guid.NewGuid().ToString("N")[..12], f.Path, f.Name, f.Mime);
				Pending.Add(item);
				All[item.Id] = item;
			}
		}
		Arrived?.Invoke();
	}

	public static List<Item> TakePending()
	{
		lock (Gate)
		{
			var list = Pending.ToList();
			Pending.Clear();
			return list;
		}
	}

	public static Item? Get(string id)
	{
		lock (Gate)
			return All.TryGetValue(id, out var item) ? item : null;
	}

	public static string SafeName(string name)
	{
		var bad = System.IO.Path.GetInvalidFileNameChars();
		var s = new string(name.Select(c => bad.Contains(c) ? '_' : c).ToArray());
		return s.Length > 80 ? s[^80..] : s;
	}

	public static string MimeFromName(string name) => System.IO.Path.GetExtension(name).ToLowerInvariant() switch
	{
		".jpg" or ".jpeg" => "image/jpeg",
		".png" => "image/png",
		".webp" => "image/webp",
		".gif" => "image/gif",
		".bmp" => "image/bmp",
		".heic" => "image/heic",
		".mp4" => "video/mp4",
		".m4v" => "video/mp4",
		".mov" => "video/quicktime",
		".3gp" => "video/3gpp",
		".webm" => "video/webm",
		".mkv" => "video/x-matroska",
		".csv" => "text/csv",
		".json" => "application/json",
		".html" or ".htm" => "text/html",
		_ => "application/octet-stream",
	};
}
