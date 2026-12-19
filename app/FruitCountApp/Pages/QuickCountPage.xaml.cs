using FruitCountApp.Controls;
using FruitCountApp.Services;
using Microsoft.Maui.Controls.Shapes;

namespace FruitCountApp.Pages;

/// <summary>Đếm nhanh bằng camera — viết hoàn toàn bằng C# (không qua giao diện web).</summary>
public partial class QuickCountPage : ContentPage
{
	const string CropKey = "quick_crop";
	static readonly Color SheetColor = Color.FromArgb("#18211B");
	static readonly Color RuleColor = Color.FromArgb("#2C3A31");
	static readonly Color MutedColor = Color.FromArgb("#7F8E83");

	readonly ResultDrawable _drawable = new();
	string? _photoPath;
	AnalyzeResult? _result;
	CancellationTokenSource? _cts;

	public QuickCountPage()
	{
		InitializeComponent();
		Canvas.Drawable = _drawable;

		foreach (var c in Fruit.CropChoices)
			CropPicker.Items.Add(c.Name);
		var saved = Preferences.Default.Get(CropKey, "auto");
		var index = 0;
		for (var i = 0; i < Fruit.CropChoices.Count; i++)
			if (Fruit.CropChoices[i].Key == saved)
				index = i;
		CropPicker.SelectedIndex = index;
		CropPicker.SelectedIndexChanged += (_, _) =>
		{
			Preferences.Default.Set(CropKey, SelectedCrop);
			if (_photoPath is not null)
				_ = AnalyzeAsync(); // đổi loại quả → đếm lại ảnh đang có
		};

		Canvas.StartInteraction += OnCanvasTouch;
		Canvas.SizeChanged += (_, _) => FitCanvas();
		// gửi ảnh sang trang web để lưu: dùng hộp chờ của app (hiện có trên Android)
		SendToWebButton.IsVisible = DeviceInfo.Current.Platform == DevicePlatform.Android;
	}

	string SelectedCrop => CropPicker.SelectedIndex >= 0 ? Fruit.CropChoices[CropPicker.SelectedIndex].Key : "auto";

	protected override void OnDisappearing()
	{
		base.OnDisappearing();
		_cts?.Cancel();
	}

	// ---------- lấy ảnh ----------

	async void OnCaptureClicked(object? sender, EventArgs e)
	{
		try
		{
			if (!MediaPicker.Default.IsCaptureSupported)
			{
				ShowError("Thiết bị này không chụp ảnh được trong app. Hãy dùng “Chọn ảnh”.");
				return;
			}
			var photo = await MediaPicker.Default.CapturePhotoAsync(PickerOptions("Chụp ảnh quả"));
			if (photo is not null)
				await UsePhotoAsync(photo);
		}
		catch (FeatureNotSupportedException)
		{
			ShowError("Thiết bị này không chụp ảnh được trong app. Hãy dùng “Chọn ảnh”.");
		}
		catch (PermissionException)
		{
			ShowError("Chưa cho phép app dùng camera. Mở Cài đặt điện thoại → Ứng dụng → FruitCount → Quyền → Camera.");
		}
		catch (Exception ex)
		{
			ShowError("Không chụp được ảnh: " + ex.Message);
		}
	}

	async void OnPickClicked(object? sender, EventArgs e)
	{
		try
		{
#if NET10_0_OR_GREATER
			var picked = await MediaPicker.Default.PickPhotosAsync(PickerOptions("Chọn ảnh quả"));
			var photo = picked?.FirstOrDefault();
#else
			var photo = await MediaPicker.Default.PickPhotoAsync(PickerOptions("Chọn ảnh quả"));
#endif
			if (photo is not null)
				await UsePhotoAsync(photo);
		}
		catch (PermissionException)
		{
			ShowError("Chưa cho phép app đọc ảnh trong máy.");
		}
		catch (Exception ex)
		{
			ShowError("Không mở được ảnh: " + ex.Message);
		}
	}

	static MediaPickerOptions PickerOptions(string title)
	{
		var options = new MediaPickerOptions { Title = title };
#if NET10_0_OR_GREATER
		options.SelectionLimit = 1;
		// xoay ảnh đúng chiều và thu về tối đa 2048 px: gửi nhanh hơn, máy chủ vẫn đếm tốt
		options.MaximumWidth = 2048;
		options.MaximumHeight = 2048;
		options.CompressionQuality = 92;
		options.RotateImage = true;
#endif
		return options;
	}

	async Task UsePhotoAsync(FileResult file)
	{
		var ext = System.IO.Path.GetExtension(file.FileName);
		if (string.IsNullOrEmpty(ext) || ext.Length > 5)
			ext = ".jpg";
		var dest = System.IO.Path.Combine(FileSystem.CacheDirectory, $"dem_nhanh_{DateTime.Now:yyyyMMdd_HHmmss}{ext.ToLowerInvariant()}");
		await using (var src = await file.OpenReadAsync())
		await using (var dst = File.Create(dest))
			await src.CopyToAsync(dst);

		_photoPath = dest;
		_result = null;
		_drawable.ImageBytes = await File.ReadAllBytesAsync(dest);
		_drawable.Result = null;
		_drawable.Selected = null;
		ResultCard.IsVisible = true;
		TotalText.Text = "…";
		UnitText.Text = "";
		Chips.Children.Clear();
		AdviceText.Text = "";
		MetaText.Text = "";
		DetailText.IsVisible = false;
		ItemList.Children.Clear();
		ListTitle.IsVisible = false;
		FitCanvas();
		Canvas.Invalidate();
		await AnalyzeAsync();
	}

	// ---------- phân tích ----------

	async Task AnalyzeAsync()
	{
		if (_photoPath is null)
			return;
		_cts?.Cancel();
		var cts = new CancellationTokenSource();
		_cts = cts;
		ErrorText.IsVisible = false;
		SetBusy(true, "Đang gửi ảnh lên máy chủ và đếm…");
		try
		{
			if (Server.Url.Length == 0)
				throw new InvalidOperationException("Chưa kết nối máy chủ phân tích. Quay lại trang đầu → “Tự tìm máy chủ”.");
			var res = await Api.AnalyzeImageAsync(Server.Url, _photoPath, SelectedCrop, cts.Token);
			if (cts.IsCancellationRequested)
				return;
			_result = res;
			_drawable.Result = res;
			_drawable.Selected = null;
			ShowResult(res);
		}
		catch (OperationCanceledException)
		{
		}
		catch (Exception ex)
		{
			ShowError(ex.Message);
			TotalText.Text = "–";
		}
		finally
		{
			if (ReferenceEquals(_cts, cts))
				SetBusy(false, "");
		}
		FitCanvas();
		Canvas.Invalidate();
	}

	void ShowResult(AnalyzeResult r)
	{
		var crops = r.Items.Select(d => d.Crop).Where(c => c.Length > 0).Distinct().ToList();
		var crop = crops.Count == 1 ? crops[0] : SelectedCrop != "auto" ? SelectedCrop : "";
		var unit = Fruit.Unit(crop);

		TotalText.Text = r.Items.Count.ToString();
		UnitText.Text = unit + (crops.Count > 0 ? " · " + string.Join(", ", crops.Select(Fruit.CropName)) : "");

		Chips.Children.Clear();
		foreach (var key in new[] { "chin", "chua_chin", "hong" })
			Chips.Children.Add(Chip($"{Fruit.RipeName(crop, key)}  {r.Items.Count(d => d.Ripeness == key)}", Fruit.ColorOf(key)));
		var unsure = r.Items.Count(d => d.Ripeness is not ("chin" or "chua_chin" or "hong"));
		if (unsure > 0)
			Chips.Children.Add(Chip($"Chưa rõ  {unsure}", Fruit.Unsure));

		if (r.Items.Count == 0)
		{
			AdviceText.Text = "Không thấy quả nào. Thử chụp gần hơn, đủ sáng, hoặc chọn đúng loại quả.";
		}
		else
		{
			var good = (double)r.Items.Count(d => d.Ripeness == "chin") / r.Items.Count;
			var pct = Math.Round(good * 100);
			AdviceText.Text = crop == "carot"
				? $"Tỉ lệ củ đạt chuẩn {pct}%."
				: good >= 0.8 ? $"Tỉ lệ chín {pct}% — nên thu hoạch." : $"Tỉ lệ chín {pct}% — chưa nên thu hoạch (mốc 80%).";
		}
		MetaText.Text = $"Máy chủ đếm trong {r.Ms / 1000.0:0.0} giây · ảnh {r.Width}×{r.Height} px"
			+ (r.Items.Count > 40 ? "\nQuả nhỏ chưa ghi số trên ảnh: chạm vào quả, hoặc chọn trong danh sách bên dưới." : "");
		DetailText.IsVisible = false;

		ItemList.Children.Clear();
		var order = ResultDrawable.Numbering(r.Items);
		foreach (var d in r.Items.OrderBy(d => order[d.Id]).Take(80))
			ItemList.Children.Add(Row(order[d.Id], d, unit));
		ListTitle.IsVisible = r.Items.Count > 0;
	}

	static View Chip(string text, Color color) => new Border
	{
		BackgroundColor = color.WithAlpha(0.16f),
		Stroke = new SolidColorBrush(color),
		StrokeThickness = 1,
		StrokeShape = new RoundRectangle { CornerRadius = 14 },
		Padding = new Thickness(12, 5),
		Margin = new Thickness(0, 0, 8, 8),
		Content = new Label { Text = text, TextColor = color, FontSize = 14, FontAttributes = FontAttributes.Bold },
	};

	View Row(int number, Detection d, string unit)
	{
		var grid = new Grid
		{
			ColumnDefinitions =
			{
				new ColumnDefinition(GridLength.Auto),
				new ColumnDefinition(GridLength.Star),
				new ColumnDefinition(GridLength.Auto),
			},
			ColumnSpacing = 10,
			Padding = new Thickness(12, 9),
		};
		grid.Add(new BoxView { Color = Fruit.ColorOf(d.Ripeness), WidthRequest = 12, HeightRequest = 12, CornerRadius = 6, VerticalOptions = LayoutOptions.Center }, 0, 0);
		grid.Add(new Label { Text = $"{Cap(unit)} số {number} · {Fruit.CropName(d.Crop)} · {Fruit.RipeName(d.Crop, d.Ripeness)}", VerticalOptions = LayoutOptions.Center }, 1, 0);
		grid.Add(new Label { Text = $"{Math.Round(d.Conf * 100)}%", TextColor = MutedColor, FontSize = 13, VerticalOptions = LayoutOptions.Center }, 2, 0);

		var card = new Border
		{
			Content = grid,
			BackgroundColor = SheetColor,
			Stroke = new SolidColorBrush(RuleColor),
			StrokeThickness = 1,
			StrokeShape = new RoundRectangle { CornerRadius = 10 },
			Padding = 0,
		};
		var tap = new TapGestureRecognizer();
		tap.Tapped += (_, _) => Select(d.Id);
		card.GestureRecognizers.Add(tap);
		return card;
	}

	static string Cap(string s) => s.Length == 0 ? s : char.ToUpper(s[0]) + s[1..];

	void OnCanvasTouch(object? sender, TouchEventArgs e)
	{
		if (e.Touches.Length == 0)
			return;
		Select(_drawable.HitTest(e.Touches[0]));
	}

	void Select(int? id)
	{
		_drawable.Selected = id;
		Canvas.Invalidate();
		var d = id is null ? null : _result?.Items.FirstOrDefault(x => x.Id == id);
		if (d is null || _result is null)
		{
			DetailText.IsVisible = false;
			return;
		}
		var order = ResultDrawable.Numbering(_result.Items);
		var unit = Fruit.Unit(d.Crop);
		DetailText.Text = $"{Cap(unit)} số {order[d.Id]}: {Fruit.CropName(d.Crop)} · {Fruit.RipeName(d.Crop, d.Ripeness)} · tin cậy {Math.Round(d.Conf * 100)}% · {Math.Round(d.Box.Width)}×{Math.Round(d.Box.Height)} px";
		DetailText.TextColor = Fruit.ColorOf(d.Ripeness);
		DetailText.IsVisible = true;
	}

	void FitCanvas()
	{
		var w = Canvas.Width > 0 ? Canvas.Width : Width - 32;
		if (w <= 0)
			return;
		var ratio = _result is { Width: > 0, Height: > 0 } r ? (double)r.Height / r.Width : 0.75;
		var info = DeviceDisplay.Current.MainDisplayInfo;
		var screenH = info.Density > 0 ? info.Height / info.Density : 800;
		var h = Math.Clamp(w * ratio, 200, Math.Max(260, screenH * 0.7));
		if (Math.Abs(Canvas.HeightRequest - h) > 1)
			Canvas.HeightRequest = h;
	}

	// ---------- khác ----------

	void OnSendToWebClicked(object? sender, EventArgs e)
	{
		if (_photoPath is null || !File.Exists(_photoPath))
			return;
		// Trang Phân tích của FruitCount nhận ảnh này vào hàng chờ; ở đó chọn lô / vườn và lưu vào lịch sử
		SharedInbox.Add(_photoPath, System.IO.Path.GetFileName(_photoPath), SharedInbox.MimeFromName(_photoPath));
	}

	void SetBusy(bool busy, string text)
	{
		BusyRow.IsVisible = busy;
		BusyText.Text = text;
		CaptureButton.IsEnabled = !busy;
		PickButton.IsEnabled = !busy;
		CropPicker.IsEnabled = !busy;
	}

	void ShowError(string message)
	{
		ErrorText.Text = message;
		ErrorText.IsVisible = true;
	}
}
