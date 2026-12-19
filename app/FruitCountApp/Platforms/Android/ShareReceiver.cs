using Android.Content;
using Android.Runtime;
using FruitCountApp.Services;
using AUri = Android.Net.Uri;

namespace FruitCountApp;

/// <summary>Nhận ảnh / video được "Chia sẻ" sang app, chép vào bộ nhớ tạm rồi đưa vào hộp chờ cho trang Phân tích.</summary>
static class ShareReceiver
{
	public static void Handle(Intent? intent)
	{
		if (intent is null)
			return;
		var action = intent.Action;
		if (action != Intent.ActionSend && action != Intent.ActionSendMultiple)
			return;

		var uris = new List<AUri>();
		var clip = intent.ClipData;
		if (clip is not null)
		{
			for (int i = 0; i < clip.ItemCount; i++)
			{
				var u = clip.GetItemAt(i)?.Uri;
				if (u is not null)
					uris.Add(u);
			}
		}
		if (uris.Count == 0)
			uris.AddRange(LegacyStreams(intent));
		if (uris.Count == 0)
			return;

		var resolver = Android.App.Application.Context.ContentResolver;
		if (resolver is null)
			return;

		_ = Task.Run(() =>
		{
			var dir = Path.Combine(FileSystem.CacheDirectory, "shared");
			Directory.CreateDirectory(dir);
			var files = new List<SharedInbox.NewFile>();
			foreach (var u in uris)
			{
				try
				{
					var name = QueryName(resolver, u) ?? $"anh_{DateTime.Now:HHmmss}.jpg";
					var mime = resolver.GetType(u) ?? SharedInbox.MimeFromName(name);
					var path = Path.Combine(dir, Guid.NewGuid().ToString("N")[..8] + "_" + SharedInbox.SafeName(name));
					using var input = resolver.OpenInputStream(u);
					if (input is null)
						continue;
					using (var output = File.Create(path))
						input.CopyTo(output);
					files.Add(new SharedInbox.NewFile(path, name, mime));
				}
				catch (Exception ex)
				{
					System.Diagnostics.Debug.WriteLine($"[FruitCount] Không đọc được tệp chia sẻ: {ex.Message}");
				}
			}
			if (files.Count > 0)
				SharedInbox.AddMany(files);
		});
	}

	static IEnumerable<AUri> LegacyStreams(Intent intent)
	{
		var list = new List<AUri>();
		try
		{
#pragma warning disable CA1422, CS0618 // cách cũ, chỉ dùng khi ClipData trống
			var one = intent.GetParcelableExtra(Intent.ExtraStream);
			var many = intent.GetParcelableArrayListExtra(Intent.ExtraStream);
#pragma warning restore CA1422, CS0618
			if (one is not null)
				list.Add(one.JavaCast<AUri>()!);
			if (many is not null)
				foreach (var p in many)
					if (p is Java.Lang.Object jo)
						list.Add(jo.JavaCast<AUri>()!);
		}
		catch
		{
		}
		return list;
	}

	static string? QueryName(ContentResolver resolver, AUri uri)
	{
		try
		{
			using var c = resolver.Query(uri, new[] { "_display_name" }, null, null, null);
			if (c is not null && c.MoveToFirst())
			{
				var i = c.GetColumnIndex("_display_name");
				if (i >= 0)
				{
					var s = c.GetString(i);
					if (!string.IsNullOrWhiteSpace(s))
						return s;
				}
			}
		}
		catch
		{
		}
		return uri.LastPathSegment;
	}
}
