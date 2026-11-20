import QtQuick

// The text cursor for every editor: Qt's own is a 1px line in the text colour
// that vanishes at fractional x on scaled screens (mid-line, between lines), so
// this one is 2px in the accent, solid while you type or move, blinking at rest.
// Use as `cursorDelegate: Caret {}`; the editor sets its x, y and height.
Rectangle {
    id: caret
    readonly property Item editor: parent
    width: 2
    color: Theme.accent
    visible: !!editor && editor.activeFocus && !editor.readOnly && editor.selectionStart === editor.selectionEnd
    Connections {
        target: caret.editor
        function onCursorPositionChanged() { caret.opacity = 1; blink.restart(); }
        function onTextChanged() { caret.opacity = 1; blink.restart(); }
    }
    Timer {
        id: blink
        running: caret.visible && Qt.styleHints.cursorFlashTime > 0
        repeat: true
        interval: Math.max(100, Qt.styleHints.cursorFlashTime / 2)
        onTriggered: caret.opacity = caret.opacity > 0 ? 0 : 1
        onRunningChanged: caret.opacity = 1
    }
}
