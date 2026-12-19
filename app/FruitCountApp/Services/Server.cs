using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.Json.Nodes;

namespace FruitCountApp.Services;

/// <summary>Một máy chủ phân tích FruitCount tìm được (chay_api.bat đang chạy trên laptop).</summary>
public sealed record ServerInfo(string Url, bool ModelOk, string Model, IReadOnlyList<string> Crops, long Ms, string Via);

/// <summary>Nhớ địa chỉ máy chủ phân tích, kiểm tra kết nối và tự dò máy chủ trong mạng Wi-Fi / qua cáp USB.</summary>
public static class Server
{
	const string PrefKey = "server_url";
	const int Port = 8000;
	static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(10) };

	/// <summary>Địa chỉ đang dùng, ví dụ http://192.168.1.5:8000 ("" = chưa chọn).</summary>
	public static string Url
	{
		get => Preferences.Default.Get(PrefKey, "");
		set
		{
			var v = Normalize(value);
			if (v == Url)
				return;
			Preferences.Default.Set(PrefKey, v);
			Changed?.Invoke(v);
		}
	}

	public static event Action<string>? Changed;

	/// <summary>Kết quả kiểm tra gần nhất của địa chỉ đang dùng (null = chưa kết nối được).</summary>
	public static ServerInfo? Last { get; private set; }

	/// <summary>"192.168.1.5" → "http://192.168.1.5:8000"; giữ nguyên địa chỉ đã ghi đủ http(s)://.</summary>
	public static string Normalize(string? input)
	{
		var s = (input ?? "").Trim().TrimEnd('/');
		if (s.Length == 0)
			return "";
		var hadScheme = s.Contains("://", StringComparison.Ordinal);
		if (!hadScheme)
			s = "http://" + s;
		if (!Uri.TryCreate(s, UriKind.Absolute, out var u) || (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps))
			return "";
		var port = !hadScheme && u.IsDefaultPort ? Port : u.Port;
		var isDefault = (u.Scheme == Uri.UriSchemeHttp && port == 80) || (u.Scheme == Uri.UriSchemeHttps && port == 443);
		return isDefault ? $"{u.Scheme}://{u.Host}" : $"{u.Scheme}://{u.Host}:{port}";
	}

	/// <summary>Gọi /api/health; trả null nếu không phải máy chủ FruitCount hoặc không trả lời kịp.</summary>
	public static async Task<ServerInfo?> CheckAsync(string url, int timeoutMs = 4000, string via = "", CancellationToken ct = default)
	{
		url = Normalize(url);
		if (url.Length == 0)
			return null;
		using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
		cts.CancelAfter(timeoutMs);
		var sw = Stopwatch.StartNew();
		try
		{
			using var res = await Http.GetAsync(url + "/api/health", cts.Token);
			if (!res.IsSuccessStatusCode)
				return null;
			var node = JsonNode.Parse(await res.Content.ReadAsStringAsync(cts.Token));
			if (node is not JsonObject o || !o.ContainsKey("ok"))
				return null;
			var crops = o["crops"] is JsonArray a
				? a.Select(x => x?.ToString() ?? "").Where(x => x.Length > 0).ToList()
				: new List<string>();
			var ok = o["ok"] is JsonValue v && v.TryGetValue<bool>(out var b) && b;
			return new ServerInfo(url, ok, o["model"]?.ToString() ?? "", crops, sw.ElapsedMilliseconds, via);
		}
		catch
		{
			return null;
		}
	}

	/// <summary>Kiểm tra địa chỉ đang dùng và nhớ kết quả vào <see cref="Last"/>.</summary>
	public static async Task<ServerInfo?> CheckCurrentAsync(CancellationToken ct = default)
	{
		var info = Url.Length > 0 ? await CheckAsync(Url, 4000, "", ct) : null;
		Last = info;
		return info;
	}

	/// <summary>Ghi nhớ kết quả kiểm tra (khi vừa chọn máy chủ này).</summary>
	public static void Remember(ServerInfo info)
	{
		if (Normalize(info.Url) == Url)
			Last = info;
	}

	/// <summary>
	/// Tự tìm máy chủ: (1) địa chỉ đã dùng, (2) localhost — chính laptop, hoặc điện thoại cắm cáp USB đã chạy adb reverse,
	/// (3) 10.0.2.2 — máy ảo Android chạy trên laptop, (4) dò cả mạng Wi-Fi (x.x.x.1 → x.x.x.254) ở cổng 8000.
	/// </summary>
	public static async Task<List<ServerInfo>> DiscoverAsync(IProgress<string>? progress = null, CancellationToken ct = default)
	{
		var found = new ConcurrentDictionary<string, ServerInfo>();
		var android = DeviceInfo.Current.Platform == DevicePlatform.Android;

		async Task Try(string url, string via, int ms)
		{
			var info = await CheckAsync(url, ms, via, ct);
			if (info is not null)
				found.TryAdd(info.Url, info);
		}

		progress?.Report(android ? "Đang thử qua cáp USB và máy ảo…" : "Đang thử máy chủ trên chính máy này…");
		var quick = new List<Task>
		{
			Try($"http://localhost:{Port}", android ? "cáp USB (adb reverse)" : "chính máy này", 2500),
		};
		if (Url.Length > 0)
			quick.Add(Try(Url, "đã dùng lần trước", 2500));
		if (android)
			quick.Add(Try($"http://10.0.2.2:{Port}", "máy ảo Android → laptop", 2500));
		await Task.WhenAll(quick);

		var hosts = SubnetHosts();
		var total = hosts.Count;
		var done = 0;
		using var gate = new SemaphoreSlim(48);
		var scans = hosts.Select(async ip =>
		{
			await gate.WaitAsync(ct);
			try
			{
				if (await PortOpenAsync(ip, Port, 700, ct))
					await Try($"http://{ip}:{Port}", "Wi-Fi", 3000);
			}
			finally
			{
				gate.Release();
				var n = Interlocked.Increment(ref done);
				if (n % 16 == 0 || n == total)
					progress?.Report($"Đang dò mạng Wi-Fi… {n}/{total}");
			}
		}).ToList();
		await Task.WhenAll(scans);

		return found.Values
			.OrderBy(x => x.Via == "Wi-Fi" ? 1 : 0)
			.ThenBy(x => x.Ms)
			.ToList();
	}

	static async Task<bool> PortOpenAsync(IPAddress ip, int port, int timeoutMs, CancellationToken ct)
	{
		using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
		using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
		cts.CancelAfter(timeoutMs);
		try
		{
			await socket.ConnectAsync(new IPEndPoint(ip, port), cts.Token);
			return socket.Connected;
		}
		catch
		{
			return false;
		}
	}

	/// <summary>Các địa chỉ cần dò: mọi máy trong (tối đa 3) mạng riêng mà thiết bị đang nối.</summary>
	static List<IPAddress> SubnetHosts()
	{
		var seen = new HashSet<string>();
		var hosts = new List<IPAddress>();
		var subnets = 0;
		foreach (var ip in LocalIPv4())
		{
			var b = ip.GetAddressBytes();
			if (!IsPrivate(b) || !seen.Add($"{b[0]}.{b[1]}.{b[2]}"))
				continue;
			if (++subnets > 3)
				break;
			for (var h = 1; h < 255; h++)
				hosts.Add(new IPAddress(new[] { b[0], b[1], b[2], (byte)h }));
		}
		return hosts;
	}

	static bool IsPrivate(byte[] b) =>
		b[0] == 10 || (b[0] == 172 && b[1] >= 16 && b[1] <= 31) || (b[0] == 192 && b[1] == 168);

	/// <summary>Địa chỉ IPv4 của thiết bị trong mạng (Wi-Fi, điểm phát…), địa chỉ chính đứng đầu.</summary>
	public static List<IPAddress> LocalIPv4()
	{
		var list = new List<IPAddress>();
		try
		{
			// Cách này không gửi gói tin nào: chỉ hỏi hệ điều hành sẽ đi ra mạng bằng địa chỉ nào
			using var s = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
			s.Connect("8.8.8.8", 53);
			if (s.LocalEndPoint is IPEndPoint ep && !IPAddress.IsLoopback(ep.Address))
				list.Add(ep.Address);
		}
		catch
		{
		}
		try
		{
			foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
			{
				if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback)
					continue;
				foreach (var ua in ni.GetIPProperties().UnicastAddresses)
				{
					var a = ua.Address;
					if (a.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(a) && !list.Contains(a))
						list.Add(a);
				}
			}
		}
		catch
		{
		}
		return list;
	}
}
