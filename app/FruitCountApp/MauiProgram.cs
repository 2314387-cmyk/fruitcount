using FruitCountApp.Controls;
using Microsoft.Maui.Handlers;

namespace FruitCountApp;

public static class MauiProgram
{
	public static MauiApp CreateMauiApp()
	{
		var builder = MauiApp.CreateBuilder();
		builder.UseMauiApp<App>();

#if ANDROID
		// Chỉ áp cho AppWebView: phục vụ giao diện web đóng gói + camera, GPS, chọn tệp (Platforms/Android/AppWebClients.cs)
		WebViewHandler.Mapper.ModifyMapping("WebViewClient", (handler, view, previous) =>
		{
			if (view is AppWebView && handler is WebViewHandler h)
				handler.PlatformView.SetWebViewClient(new AppWebViewClient(h));
			else
				previous?.Invoke(handler, view);
		});
		WebViewHandler.Mapper.ModifyMapping("WebChromeClient", (handler, view, previous) =>
		{
			if (view is AppWebView)
				handler.PlatformView.SetWebChromeClient(new AppWebChromeClient(handler));
			else
				previous?.Invoke(handler, view);
		});
		WebViewHandler.Mapper.AppendToMapping("FruitCountSettings", (handler, view) =>
		{
			if (view is not AppWebView)
				return;
			var s = handler.PlatformView.Settings;
			s.JavaScriptEnabled = true;
			s.DomStorageEnabled = true;
			s.MediaPlaybackRequiresUserGesture = false;
			// trang web (https trong app) được gọi máy chủ phân tích http://…:8000 trên laptop
			s.MixedContentMode = global::Android.Webkit.MixedContentHandling.AlwaysAllow;
			s.SetGeolocationEnabled(true);
			s.AllowFileAccess = true;
			// cỡ chữ hệ thống không làm vỡ bố cục web
			s.TextZoom = 100;
			var ua = s.UserAgentString ?? "";
			if (!ua.Contains("FruitCountApp", StringComparison.Ordinal))
				s.UserAgentString = ua + " FruitCountApp/1.0";
			// gỡ lỗi trang web bằng Chrome trên laptop: chrome://inspect
			global::Android.Webkit.WebView.SetWebContentsDebuggingEnabled(true);
		});
#endif

		return builder.Build();
	}
}
