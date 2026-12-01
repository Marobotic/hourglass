import SwiftUI

// Timing curves shared with Android and Metro; reduce motion is also enforced
// on the window transaction, including native transitions and numeric text.
enum PhoneMotion {
    static let page = Animation.timingCurve(0.2, 0, 0, 1, duration: 0.26)
    static let indicator = Animation.timingCurve(0.34, 1.4, 0.64, 1, duration: 0.24)
    static let row = Animation.timingCurve(0.2, 0, 0, 1, duration: 0.22)
}

struct MotionPolicy: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.scenePhase) private var phase
    func body(content: Content) -> some View {
        content.transaction { transaction in
            if reduced || phase != .active {
                transaction.animation = nil
                transaction.disablesAnimations = true
            }
        }
    }
}
