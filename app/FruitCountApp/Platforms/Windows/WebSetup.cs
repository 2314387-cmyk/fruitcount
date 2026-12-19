using FruitCountApp.Services;
using Microsoft.Web.WebView2.Core;

namespace FruitCountApp;

/// <summary>
/// Windows: WebView2 đọc thẳng thư mục wwwroot (giao diện web đã đóng gói cạnh tệp .exe) qua địa chỉ
/// https://app.fruitcount.example/ và tự cho phép camera, vị trí.
/// </summary>
static class WebSetup
{
	public static async Task InitAsync(Microsoft.UI.Xaml.Controls.WebView2 web)
	{
		await web.EnsureCoreWebView2Async();
		var core = web.CoreWebView2;

		var folder = Path.Combine(AppContext.BaseDirectory, "wwwroot");
		if (!Directory.Exists(folder))
		{
			try
			{
				folder = Path.Combine(global::Windows.ApplicationModel.Package.Current.InstalledLocation.Path, "wwwroot");
			}
			catch
			{
			}
		}
		core.SetVirtualHostNameToFolderMapping(NativeHost.WindowsHost, folder, CoreWebView2HostResourceAccessKind.Allow);

		core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Allow;
		core.Settings.IsStatusBarEnabled = false;
		if (!core.Settings.UserAgent.Contains("FruitCountApp", StringComparison.Ordinal))
			core.Settings.UserAgent += " FruitCountApp/1.0";
	}
}
