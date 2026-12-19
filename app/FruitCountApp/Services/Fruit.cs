namespace FruitCountApp.Services;

/// <summary>Tên loại quả, mức chín và màu — giống hệt bản web (frontend/js/services/config.js, css/tokens.css).</summary>
public static class Fruit
{
	public static readonly IReadOnlyList<(string Key, string Name)> CropChoices = new[]
	{
		("auto", "Tự động nhận diện"),
		("cacao", "Ca cao"),
		("hong", "Hồng giòn"),
		("dau", "Dâu tây"),
		("carot", "Cà rốt"),
	};

	public static string CropName(string crop) => crop switch
	{
		"cacao" => "Ca cao",
		"hong" => "Hồng giòn",
		"dau" => "Dâu tây",
		"carot" => "Cà rốt",
		_ => crop,
	};

	/// <summary>Cà rốt không "chín": ba mức là Đạt chuẩn / Chưa đạt / Hỏng (cùng khoá chin / chua_chin / hong).</summary>
	public static string RipeName(string crop, string ripeness) => crop == "carot"
		? ripeness switch { "chin" => "Đạt chuẩn", "chua_chin" => "Chưa đạt", "hong" => "Hỏng", _ => "Chưa rõ" }
		: ripeness switch { "chin" => "Chín", "chua_chin" => "Chưa chín", "hong" => "Hỏng", _ => "Chưa rõ" };

	public static string Unit(string crop) => crop == "carot" ? "củ" : "quả";

	public static readonly Color Ripe = Color.FromArgb("#F07F32");
	public static readonly Color Unripe = Color.FromArgb("#86B850");
	public static readonly Color Bad = Color.FromArgb("#C07792");
	public static readonly Color Unsure = Color.FromArgb("#7F8A83");

	public static Color ColorOf(string ripeness) => ripeness switch
	{
		"chin" => Ripe,
		"chua_chin" => Unripe,
		"hong" => Bad,
		_ => Unsure,
	};
}
