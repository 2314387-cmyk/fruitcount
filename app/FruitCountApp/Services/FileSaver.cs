namespace FruitCountApp.Services;

/// <summary>Lưu tệp mà web tải xuống (báo cáo CSV/HTML, ảnh kết quả, bản sao lưu).</summary>
public static class FileSaver
{
	/// <returns>Nơi đã lưu, để web báo lại cho người dùng.</returns>
	public static string Save(byte[] data, string name, string mime)
	{
		name = SharedInbox.SafeName(string.IsNullOrWhiteSpace(name) ? "fruitcount" : name.Trim());
#if ANDROID
		if (OperatingSystem.IsAndroidVersionAtLeast(29))
		{
			try
			{
				SaveToDownloads(data, name, mime);
				return "Tải xuống/FruitCount/" + name;
			}
			catch (Exception ex)
			{
				System.Diagnostics.Debug.WriteLine($"[FruitCount] Không lưu được vào Tải xuống: {ex.Message}");
			}
		}
#endif
		// Máy cũ (Android 9 trở xuống) hoặc lỗi: lưu tạm rồi mở bảng Chia sẻ để người dùng chọn nơi lưu / gửi đi
		var path = Path.Combine(FileSystem.CacheDirectory, name);
		File.WriteAllBytes(path, data);
		MainThread.BeginInvokeOnMainThread(async () =>
		{
			try
			{
				await Share.Default.RequestAsync(new ShareFileRequest { Title = name, File = new ShareFile(path, mime) });
			}
			catch (Exception ex)
			{
				System.Diagnostics.Debug.WriteLine($"[FruitCount] Không mở được Chia sẻ: {ex.Message}");
			}
		});
		return "share";
	}

#if ANDROID
	[System.Runtime.Versioning.SupportedOSPlatform("android29.0")]
	static void SaveToDownloads(byte[] data, string name, string mime)
	{
		var ctx = global::Android.App.Application.Context;
		var resolver = ctx.ContentResolver ?? throw new IOException("Không có ContentResolver.");
		var values = new global::Android.Content.ContentValues();
		values.Put("_display_name", name);
		values.Put("mime_type", mime);
		values.Put("relative_path", global::Android.OS.Environment.DirectoryDownloads + "/FruitCount");
		var uri = resolver.Insert(global::Android.Provider.MediaStore.Downloads.ExternalContentUri, values)
			?? throw new IOException("Không tạo được tệp trong Tải xuống.");
		using (var output = resolver.OpenOutputStream(uri) ?? throw new IOException("Không ghi được tệp."))
			output.Write(data, 0, data.Length);
		MainThread.BeginInvokeOnMainThread(() =>
			global::Android.Widget.Toast.MakeText(ctx, "Đã lưu vào Tải xuống/FruitCount: " + name, global::Android.Widget.ToastLength.Long)?.Show());
	}
#endif
}
