using FruitCountApp.Services;

namespace FruitCountApp.Pages;

public partial class MainPage : ContentPage
{
	static readonly Color OkColor = Color.FromArgb("#6CC07E");
	static readonly Color ErrColor = Color.FromArgb("#F2948C");
	static readonly Color WarnColor = Color.FromArgb("#F07F32");
	static readonly Color IdleColor = Color.FromArgb("#7F8E83");
	const string AutoOpenKey = "auto_open_web";

	bool _first = true;
	bool _wantWeb;
	bool _webStarted;
	bool _webLoaded;
#if WINDOWS
	bool _platformReady; // Windows: phải gắn thư mục wwwroot vào WebView2 trước khi mở trang
#else
	bool _platformReady = true;
#endif
	CancellationTokenSource? _scanCts;

	public MainPage()
	{
		InitializeComponent();
		NavigationPage.SetHasNavigationBar(this, false);
#if NET10_0_OR_GREATER
		SafeAreaEdges = SafeAreaEdges.All; // không vẽ đè lên thanh trạng thái / thanh điều hướng của Android
#endif
#if WINDOWS
		WinBar.IsVisible = true;
#endif
		VersionLabel.Text = $"Phiên bản {AppInfo.Current.VersionString} · {DeviceInfo.Current.Platform}";
		AddressEntry.Text = Server.Url;
		AutoOpenSwitch.IsToggled = Preferences.Default.Get(AutoOpenKey, false);

		Home.SizeChanged += (_, _) =>
		{
			// màn hình rộng (laptop): nội dung ở giữa, rộng tối đa 720
			var side = Math.Max(20, (Home.Width - 720) / 2);
			HomeStack.Padding = new Thickness(side, 24, side, 32);
		};

		Web.Navigating += OnWebNavigating;
		Web.Navigated += OnWebNavigated;
		Web.HandlerChanged += OnWebHandlerChanged;

		Server.Changed += url => MainThread.BeginInvokeOnMainThread(() => _ = PushApiToWebAsync(url));
		SharedInbox.Arrived += () => MainThread.BeginInvokeOnMainThread(() => _ = OpenWebAsync(checkInbox: true));
	}

	protected override async void OnAppearing()
	{
		base.OnAppearing();
		try
		{
			if (!_first)
			{
				if (Home.IsVisible)
					await RefreshStatusAsync();
				return;
			}
			_first = false;

#if WINDOWS
			if (Server.Url.Length == 0)
				Server.Url = "http://localhost:8000"; // laptop: máy chủ chạy ngay trên máy này
#endif
			// Nạp sẵn FruitCount ở lớp dưới để lúc bấm "Mở FruitCount" là có ngay
			_wantWeb = true;
			TryLoadWeb();
			var info = await RefreshStatusAsync();
			if (SharedInbox.HasPending)
				await OpenWebAsync(checkInbox: true);
			else if (AutoOpenSwitch.IsToggled)
				await OpenWebAsync(checkInbox: false);
			if (info is null)
				await DiscoverAsync(auto: true);
		}
		catch (Exception ex)
		{
			System.Diagnostics.Debug.WriteLine($"[FruitCount] Khởi động: {ex}");
		}
	}

	// ================= Trang web FruitCount =================

	void TryLoadWeb()
	{
		if (!_wantWeb || !_platformReady || _webStarted)
			return;
		_webStarted = true;
		_webLoaded = false;
		ShowCover("Đang mở FruitCount…", spinning: true);
		Web.Source = new UrlWebViewSource { Url = NativeHost.StartUrl(Server.Url) };
	}

	async void OnWebHandlerChanged(object? sender, EventArgs e)
	{
#if WINDOWS
		if (Web.Handler?.PlatformView is not Microsoft.UI.Xaml.Controls.WebView2 wv2)
			return;
		try
		{
			await WebSetup.InitAsync(wv2);
		}
		catch (Exception ex)
		{
			ShowCover("Không khởi động được WebView2: " + ex.Message +
				"\nCài Microsoft Edge WebView2 Runtime rồi mở lại app.", spinning: false);
			return;
		}
		_platformReady = true;
		_webStarted = false; // WebView mới → nạp lại trang
		TryLoadWeb();
#else
		await Task.CompletedTask;
#endif
	}

	void OnWebNavigated(object? sender, WebNavigatedEventArgs e)
	{
		if (!NativeHost.IsAppUrl(e.Url))
			return;
		if (e.Result == WebNavigationResult.Success)
		{
			_webLoaded = true;
			WebCover.IsVisible = false;
			_ = PushApiToWebAsync(Server.Url);
			_ = CheckInboxAsync();
		}
		else
		{
			ShowCover("Không mở được giao diện FruitCount trong app.", spinning: false, retry: true);
		}
	}

	async void OnWebNavigating(object? sender, WebNavigatingEventArgs e)
	{
		var url = e.Url ?? "";

		// Lệnh từ trang web gửi sang app: fcapp://connect, fcapp://home, fcapp://quick
		if (url.StartsWith("fcapp:", StringComparison.OrdinalIgnoreCase))
		{
			e.Cancel = true;
			var cmd = url["fcapp:".Length..].TrimStart('/').ToLowerInvariant();
			if (cmd.StartsWith("quick", StringComparison.Ordinal))
				await Navigation.PushAsync(new QuickCountPage());
			else
			{
				ShowHome();
				if (cmd.StartsWith("connect", StringComparison.Ordinal))
					AddressEntry.Focus();
			}
			return;
		}

		if (NativeHost.IsAppUrl(url) || IsInternal(url))
			return;

		// Liên kết ra ngoài (nguồn bản đồ, tài liệu…): mở bằng trình duyệt của máy, không rời app
		if (url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
			|| url.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase) || url.StartsWith("tel:", StringComparison.OrdinalIgnoreCase))
		{
			e.Cancel = true;
			try
			{
				await Launcher.Default.OpenAsync(new Uri(url));
			}
			catch (Exception ex)
			{
				System.Diagnostics.Debug.WriteLine($"[FruitCount] Mở liên kết: {ex.Message}");
			}
		}
	}

	/// <summary>Địa chỉ phải để WebView tự tải (khung ẩn của Firebase / Google, blob, data…), không mở ra trình duyệt.</summary>
	static bool IsInternal(string url)
	{
		if (url.StartsWith("about:", StringComparison.OrdinalIgnoreCase) || url.StartsWith("blob:", StringComparison.OrdinalIgnoreCase)
			|| url.StartsWith("data:", StringComparison.OrdinalIgnoreCase) || url.StartsWith("javascript:", StringComparison.OrdinalIgnoreCase))
			return true;
		if (!Uri.TryCreate(url, UriKind.Absolute, out var u))
			return true;
		var h = u.Host.ToLowerInvariant();
		return h.EndsWith("firebaseapp.com", StringComparison.Ordinal) || h.EndsWith("web.app", StringComparison.Ordinal)
			|| h.EndsWith("googleapis.com", StringComparison.Ordinal) || h.EndsWith("gstatic.com", StringComparison.Ordinal)
			|| h.EndsWith("google.com", StringComparison.Ordinal) || h.EndsWith("firebaseio.com", StringComparison.Ordinal);
	}

	async Task PushApiToWebAsync(string url)
	{
		if (!_webLoaded || string.IsNullOrEmpty(url))
			return;
		try
		{
			await Web.EvaluateJavaScriptAsync($"window.FCApp && window.FCApp.setApi('{Js(url)}')");
		}
		catch (Exception ex)
		{
			System.Diagnostics.Debug.WriteLine($"[FruitCount] Gửi địa chỉ máy chủ cho web: {ex.Message}");
		}
	}

	async Task CheckInboxAsync()
	{
		if (!_webLoaded || DeviceInfo.Current.Platform != DevicePlatform.Android)
			return;
		try
		{
			await Web.EvaluateJavaScriptAsync("window.FCApp && window.FCApp.checkInbox()");
		}
		catch (Exception ex)
		{
			System.Diagnostics.Debug.WriteLine($"[FruitCount] Hộp chờ: {ex.Message}");
		}
	}

	static string Js(string s) => s.Replace("\\", "\\\\", StringComparison.Ordinal).Replace("'", "\\'", StringComparison.Ordinal);

	public async Task OpenWebAsync(bool checkInbox)
	{
		if (Navigation.NavigationStack.Count > 1)
			await Navigation.PopToRootAsync(false);
		Home.IsVisible = false;
		_wantWeb = true;
		if (!_webStarted)
			TryLoadWeb();
		if (checkInbox)
			await CheckInboxAsync();
	}

	void ShowHome()
	{
		Home.IsVisible = true;
		_ = RefreshStatusAsync();
	}

	void ShowCover(string text, bool spinning, bool retry = false)
	{
		WebCover.IsVisible = true;
		WebCoverText.Text = text;
		WebSpinner.IsRunning = spinning;
		WebSpinner.IsVisible = spinning;
		WebRetry.IsVisible = retry;
	}

	void OnRetryClicked(object? sender, EventArgs e)
	{
		_webStarted = false;
		TryLoadWeb();
	}

	protected override bool OnBackButtonPressed()
	{
		if (!Home.IsVisible)
		{
#if ANDROID
			if (Web.Handler?.PlatformView is global::Android.Webkit.WebView aw && aw.CanGoBack() && !IsTopLevel(aw.Url))
			{
				aw.GoBack();
				return true;
			}
#endif
			ShowHome();
			return true;
		}
		return base.OnBackButtonPressed();
	}

	/// <summary>Trang tổng quan / đăng nhập: bấm quay lại thì về trang đầu của app (tránh vòng lặp chuyển trang).</summary>
	static bool IsTopLevel(string? url)
	{
		var i = url?.IndexOf('#') ?? -1;
		var route = i >= 0 ? url![(i + 1)..].Split('?')[0] : "";
		return route is "" or "/" or "/login" or "/register" or "/forgot";
	}

	void OnOpenWebClicked(object? sender, EventArgs e) => _ = OpenWebAsync(checkInbox: true);

	void OnHomeClicked(object? sender, EventArgs e) => ShowHome();

	async void OnQuickClicked(object? sender, EventArgs e)
	{
		if (Server.Last is null && await RefreshStatusAsync() is null)
		{
			await Alert("Chưa kết nối máy chủ", "Đếm nhanh cần máy chủ phân tích trên laptop. Bấm “Tự tìm máy chủ” hoặc nhập địa chỉ trước nhé.");
			ShowHome();
			return;
		}
		await Navigation.PushAsync(new QuickCountPage());
	}

	void OnAutoOpenToggled(object? sender, ToggledEventArgs e) => Preferences.Default.Set(AutoOpenKey, e.Value);

	// ================= Máy chủ phân tích =================

	async Task<ServerInfo?> RefreshStatusAsync()
	{
		if (Server.Url.Length == 0)
		{
			SetStatus(IdleColor, "Chưa chọn máy chủ. Bấm “Tự tìm máy chủ” hoặc nhập địa chỉ hiện trên cửa sổ chay_api_cho_app.bat.");
			return null;
		}
		SetStatus(IdleColor, $"Đang kiểm tra {Server.Url}…");
		var info = await Server.CheckCurrentAsync();
		if (info is null)
			SetStatus(ErrColor, $"Không kết nối được {Server.Url}. Kiểm tra laptop đã chạy chay_api_cho_app.bat và cùng mạng Wi-Fi, rồi bấm “Tự tìm máy chủ”.");
		else
			SetStatus(info.ModelOk ? OkColor : WarnColor, Describe(info));
		return info;
	}

	static string Describe(ServerInfo i)
	{
		var crops = i.Crops.Count > 0 ? string.Join(", ", i.Crops.Select(Fruit.CropName)) : "";
		return i.ModelOk
			? $"Đã kết nối {i.Url} · {i.Ms} ms" + (crops.Length > 0 ? $"\nNhận diện được: {crops}" : "")
			: $"Đã thấy máy chủ {i.Url} nhưng máy chủ chưa nạp được model (xem cửa sổ chay_api_cho_app.bat).";
	}

	void SetStatus(Color color, string text)
	{
		StatusDot.Color = color;
		StatusText.Text = text;
		WinBarStatus.Text = text.Replace('\n', ' ');
	}

	async void OnConnectClicked(object? sender, EventArgs e)
	{
		var url = Server.Normalize(AddressEntry.Text);
		if (url.Length == 0)
		{
			await Alert("Địa chỉ chưa đúng", "Nhập địa chỉ dạng 192.168.1.5:8000 hoặc http://192.168.1.5:8000.");
			return;
		}
		AddressEntry.Unfocus();
		SetStatus(IdleColor, $"Đang kiểm tra {url}…");
		var info = await Server.CheckAsync(url, 6000);
		if (info is null)
		{
			SetStatus(ErrColor, $"Không thấy máy chủ FruitCount ở {url}. Kiểm tra địa chỉ, laptop đã chạy chay_api_cho_app.bat và cùng Wi-Fi.");
			return;
		}
		UseServer(info);
	}

	void UseServer(ServerInfo info)
	{
		Server.Url = info.Url;
		Server.Remember(info);
		AddressEntry.Text = info.Url;
		SetStatus(info.ModelOk ? OkColor : WarnColor, Describe(info));
	}

	void OnDiscoverClicked(object? sender, EventArgs e)
	{
		if (_scanCts is not null)
		{
			_scanCts.Cancel(); // bấm lần nữa để dừng
			return;
		}
		_ = DiscoverAsync(auto: false);
	}

	async Task DiscoverAsync(bool auto)
	{
		if (_scanCts is not null)
			return;
		_scanCts = new CancellationTokenSource();
		DiscoverButton.Text = "Dừng tìm";
		ScanRow.IsVisible = true;
		ScanText.Text = "Đang tìm máy chủ…";
		FoundList.Children.Clear();
		try
		{
			var progress = new Progress<string>(s => ScanText.Text = s);
			var found = await Server.DiscoverAsync(progress, _scanCts.Token);
			if (found.Count == 0)
			{
				ScanText.Text = "Không tìm thấy máy chủ nào. Kiểm tra laptop đã chạy chay_api_cho_app.bat, điện thoại và laptop cùng Wi-Fi (hoặc cắm cáp USB), rồi thử lại.";
				return;
			}
			ScanRow.IsVisible = false;
			if (found.Count == 1 || auto && Server.Last is null)
			{
				UseServer(found[0]); // chỉ một máy chủ (hoặc tự tìm lúc mở app): dùng luôn
			}
			foreach (var info in found)
			{
				var b = new Button
				{
					Text = $"{info.Url}  ·  {info.Via}  ·  {info.Ms} ms",
					HorizontalOptions = LayoutOptions.Fill,
				};
				var chosen = info;
				b.Clicked += (_, _) => UseServer(chosen);
				FoundList.Children.Add(b);
			}
		}
		catch (OperationCanceledException)
		{
			ScanText.Text = "Đã dừng tìm.";
		}
		catch (Exception ex)
		{
			ScanText.Text = "Lỗi khi tìm: " + ex.Message;
		}
		finally
		{
			_scanCts.Dispose();
			_scanCts = null;
			DiscoverButton.Text = "Tự tìm máy chủ (Wi-Fi hoặc cáp USB)";
		}
	}

	Task Alert(string title, string message)
	{
#if NET10_0_OR_GREATER
		return DisplayAlertAsync(title, message, "OK");
#else
		return DisplayAlert(title, message, "OK");
#endif
	}
}
