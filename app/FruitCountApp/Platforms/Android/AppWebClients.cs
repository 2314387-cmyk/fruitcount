using Android.Webkit;
using FruitCountApp.Services;
using Microsoft.Maui.Handlers;
using Microsoft.Maui.Platform;
using AUri = Android.Net.Uri;
using AWebView = Android.Webkit.WebView;

namespace FruitCountApp;

/// <summary>
/// Trả giao diện web đóng gói trong app cho địa chỉ https://appassets.androidplatform.net/… (không cần mạng),
/// cùng các lệnh /__native/… của app. Mọi địa chỉ khác (Firebase, bản đồ, máy chủ phân tích) đi mạng như thường.
/// </summary>
public class AppWebViewClient : MauiWebViewClient
{
	public AppWebViewClient(WebViewHandler handler) : base(handler)
	{
	}

	public override WebResourceResponse? ShouldInterceptRequest(AWebView? view, IWebResourceRequest? request)
	{
		var url = request?.Url;
		if (url is null || !string.Equals(url.Host, NativeHost.AndroidHost, StringComparison.OrdinalIgnoreCase))
			return base.ShouldInterceptRequest(view, request);

		var reply = NativeHost.Handle(url.Path ?? "/", name => url.GetQueryParameter(name));
		var headers = new Dictionary<string, string>
		{
			["Cache-Control"] = "no-cache",
			["Access-Control-Allow-Origin"] = "*",
		};
		return new WebResourceResponse(reply.Mime, NativeHost.IsText(reply.Mime) ? "utf-8" : null,
			reply.Status, Reason(reply.Status), headers, reply.Body);
	}

	static string Reason(int status) => status switch
	{
		200 => "OK",
		400 => "Bad Request",
		403 => "Forbidden",
		404 => "Not Found",
		413 => "Payload Too Large",
		503 => "Service Unavailable",
		_ => "Error",
	};
}

/// <summary>
/// Cho trang web dùng camera (chụp / quay trực tiếp), GPS và hộp chọn ảnh / video của điện thoại.
/// Kế thừa MauiWebChromeClient để giữ chế độ xem video toàn màn hình của MAUI.
/// </summary>
public class AppWebChromeClient : MauiWebChromeClient
{
	public AppWebChromeClient(IWebViewHandler handler) : base(handler)
	{
	}

	public override void OnPermissionRequest(PermissionRequest? request)
	{
		if (request is null)
			return;
		var resources = request.GetResources() ?? Array.Empty<string>();
		MainThread.BeginInvokeOnMainThread(async () =>
		{
			var granted = new List<string>();
			foreach (var res in resources)
			{
				if (res == PermissionRequest.ResourceVideoCapture)
				{
					if (await Ask<Permissions.Camera>())
						granted.Add(res);
				}
				else if (res == PermissionRequest.ResourceAudioCapture)
				{
					if (await Ask<Permissions.Microphone>())
						granted.Add(res);
				}
				else
				{
					granted.Add(res);
				}
			}
			try
			{
				if (granted.Count > 0)
					request.Grant(granted.ToArray());
				else
					request.Deny();
			}
			catch (Exception ex)
			{
				System.Diagnostics.Debug.WriteLine($"[FruitCount] Quyền WebView: {ex.Message}");
			}
		});
	}

	public override void OnGeolocationPermissionsShowPrompt(string? origin, GeolocationPermissions.ICallback? callback)
	{
		MainThread.BeginInvokeOnMainThread(async () =>
		{
			var ok = await Ask<Permissions.LocationWhenInUse>();
			callback?.Invoke(origin, ok, false);
		});
	}

	/// <summary>Ô chọn tệp của web: chọn nhiều ảnh / video, hoặc mở camera khi ô có thuộc tính capture.</summary>
	public override bool OnShowFileChooser(AWebView? webView, IValueCallback? filePathCallback, FileChooserParams? fileChooserParams)
	{
		if (filePathCallback is null)
			return false;
		var accept = string.Join(",", fileChooserParams?.GetAcceptTypes() ?? Array.Empty<string>()).ToLowerInvariant();
		var multiple = fileChooserParams?.Mode == ChromeFileChooserMode.OpenMultiple;
		var capture = fileChooserParams?.IsCaptureEnabled == true;

		MainThread.BeginInvokeOnMainThread(async () =>
		{
			Java.Lang.Object? result = null;
			try
			{
				var paths = await PickPathsAsync(accept, multiple, capture);
				if (paths.Count > 0)
					result = ToJava(paths.Select(p => AUri.FromFile(new Java.IO.File(p))!).ToArray());
			}
			catch (Exception ex)
			{
				System.Diagnostics.Debug.WriteLine($"[FruitCount] Chọn tệp: {ex.Message}");
			}
			// luôn trả lời (kể cả null khi huỷ), nếu không WebView sẽ không mở hộp chọn lần sau
			filePathCallback.OnReceiveValue(result);
		});
		return true;
	}

	static Java.Lang.Object? ToJava(AUri[] uris) => uris;

	static async Task<List<string>> PickPathsAsync(string accept, bool multiple, bool capture)
	{
		var wantVideo = accept.Contains("video", StringComparison.Ordinal);
		var wantImage = accept.Contains("image", StringComparison.Ordinal) || accept.Length == 0;
		if (capture && (wantVideo || wantImage))
		{
			var shot = wantVideo && !wantImage
				? await MediaPicker.Default.CaptureVideoAsync()
				: await MediaPicker.Default.CapturePhotoAsync();
			return shot is null ? new List<string>() : new List<string> { shot.FullPath };
		}

		var mimes = new List<string>();
		foreach (var t in accept.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
		{
			if (t.Contains('/'))
				mimes.Add(t);
			else if (t.StartsWith('.'))
				mimes.Add(SharedInbox.MimeFromName("x" + t));
		}
		if (mimes.Count == 0)
			mimes.Add("*/*");
		var options = new PickOptions
		{
			PickerTitle = "Chọn tệp",
			FileTypes = new FilePickerFileType(new Dictionary<DevicePlatform, IEnumerable<string>> { [DevicePlatform.Android] = mimes }),
		};

		if (multiple)
		{
			var many = await FilePicker.Default.PickMultipleAsync(options);
			return many?.Where(f => f is not null).Select(f => f!.FullPath).ToList() ?? new List<string>();
		}
		var one = await FilePicker.Default.PickAsync(options);
		return one is null ? new List<string>() : new List<string> { one.FullPath };
	}

	static async Task<bool> Ask<T>() where T : Permissions.BasePermission, new()
	{
		try
		{
			var status = await Permissions.CheckStatusAsync<T>();
			if (status != PermissionStatus.Granted)
				status = await Permissions.RequestAsync<T>();
			return status == PermissionStatus.Granted;
		}
		catch (Exception ex)
		{
			System.Diagnostics.Debug.WriteLine($"[FruitCount] Xin quyền {typeof(T).Name}: {ex.Message}");
			return false;
		}
	}
}
