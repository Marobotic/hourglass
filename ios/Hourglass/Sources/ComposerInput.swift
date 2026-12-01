import SwiftUI
import UIKit

// A real text input: hardware Return sends, Shift+Return inserts a line,
// Up edits the last user message, and pasting an image uses the upload path.
struct ComposerInput: UIViewRepresentable {
    @Binding var text: String
    @Binding var height: CGFloat
    var enabled: Bool
    var placeholder: String
    var send: () -> Void
    var editLast: () -> Void
    var pasteImage: () -> Void

    func makeUIView(context: Context) -> ComposerTextView {
        let view = ComposerTextView()
        view.delegate = context.coordinator
        view.backgroundColor = .clear
        view.textColor = UIColor(H.fg)
        view.font = UIFont(name: "JetBrainsMonoNF-Regular", size: 15)
        view.tintColor = UIColor(H.accent)
        view.textContainerInset = UIEdgeInsets(top: 12, left: 0, bottom: 12, right: 0)
        view.textContainer.lineFragmentPadding = 0
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        view.accessibilityLabel = "Message"
        return view
    }
    func updateUIView(_ view: ComposerTextView, context: Context) {
        context.coordinator.parent = self
        if view.text != text { view.text = text }
        view.isEditable = enabled
        view.send = send; view.editLast = editLast; view.pasteImage = pasteImage
        view.placeholder = placeholder
        context.coordinator.resize(view)
    }
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    final class Coordinator: NSObject, UITextViewDelegate {
        var parent: ComposerInput
        init(_ parent: ComposerInput) { self.parent = parent }
        func textViewDidChange(_ textView: UITextView) {
            parent.text = textView.text
            resize(textView)
        }
        func resize(_ view: UITextView) {
            let width = max(80, view.bounds.width)
            let wanted = min(180, max(44, view.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude)).height))
            view.isScrollEnabled = wanted >= 180
            if abs(parent.height - wanted) > 1 {
                DispatchQueue.main.async { self.parent.height = wanted }
            }
            view.setNeedsDisplay()
        }
    }
}

final class ComposerTextView: UITextView {
    var send: () -> Void = {}
    var editLast: () -> Void = {}
    var pasteImage: () -> Void = {}
    var placeholder = ""
    override var keyCommands: [UIKeyCommand]? {
        (super.keyCommands ?? []) + [
            UIKeyCommand(input: "\r", modifierFlags: [], action: #selector(sendMessage)),
            UIKeyCommand(input: "\r", modifierFlags: .shift, action: #selector(newline)),
            UIKeyCommand(input: UIKeyCommand.inputUpArrow, modifierFlags: [], action: #selector(previousMessage))
        ]
    }
    @objc private func sendMessage() { send() }
    @objc private func newline() { insertText("\n") }
    @objc private func previousMessage() { if text.isEmpty { editLast() } }
    override func paste(_ sender: Any?) {
        if UIPasteboard.general.hasImages { pasteImage() } else { super.paste(sender) }
    }
    override func draw(_ rect: CGRect) {
        super.draw(rect)
        guard text.isEmpty else { return }
        (placeholder as NSString).draw(in: CGRect(x: 0, y: 12, width: bounds.width, height: 24), withAttributes: [
            .font: font ?? UIFont.monospacedSystemFont(ofSize: 15, weight: .regular),
            .foregroundColor: UIColor(H.faint)
        ])
    }
}
