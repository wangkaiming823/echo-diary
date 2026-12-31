import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private weak var privacyCover: UIView?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        // UIKit may already have loaded the bridge from Main.storyboard.
        let sceneWindow = window ?? UIWindow(windowScene: windowScene)
        window = sceneWindow
        if sceneWindow.rootViewController == nil {
            sceneWindow.rootViewController = CAPBridgeViewController()
        }
        sceneWindow.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        // Hide diary content in the app switcher, not during a permission prompt.
        guard let window = window, privacyCover == nil else { return }
        let cover = UILabel(frame: window.bounds)
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.backgroundColor = .systemBackground
        cover.text = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String
        cover.textAlignment = .center
        cover.textColor = .secondaryLabel
        cover.isUserInteractionEnabled = false
        window.addSubview(cover)
        privacyCover = cover
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        privacyCover?.removeFromSuperview()
        privacyCover = nil
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
