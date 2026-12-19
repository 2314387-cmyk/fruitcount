using FruitCountApp.Pages;

namespace FruitCountApp;

public partial class App : Application
{
	public App()
	{
		InitializeComponent();
		UserAppTheme = AppTheme.Dark;
	}

	protected override Window CreateWindow(IActivationState? activationState)
	{
		var window = new Window(new NavigationPage(new MainPage())) { Title = "FruitCount" };
#if WINDOWS
		window.Width = 1280;
		window.Height = 860;
#endif
		return window;
	}
}
