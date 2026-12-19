using Microsoft.UI.Xaml;

namespace FruitCountApp.WinUI;

/// <summary>Điểm khởi động của app trên Windows.</summary>
public partial class App : MauiWinUIApplication
{
	public App()
	{
		this.InitializeComponent();
	}

	protected override MauiApp CreateMauiApp() => MauiProgram.CreateMauiApp();
}
