Output "outputs/videos/vyoma-live-proof-2026-09-02/vyoma-terminal-mismatch.mp4"
Set Shell "zsh"
Set Width 1440
Set Height 810
Set FontSize 20
Set TypingSpeed 12ms
Set Theme { "name": "Vyoma Proof", "background": "#071827", "foreground": "#f3f7f5", "black": "#071827", "red": "#f08a79", "green": "#68d2c6", "yellow": "#efc76f", "blue": "#78b8d8", "magenta": "#c99bd7", "cyan": "#68d2c6", "white": "#f3f7f5", "brightBlack": "#698078", "brightRed": "#f08a79", "brightGreen": "#68d2c6", "brightYellow": "#efc76f", "brightBlue": "#78b8d8", "brightMagenta": "#c99bd7", "brightCyan": "#68d2c6", "brightWhite": "#ffffff" }
Hide
Type "clear"
Enter
Show
Type "node scripts/video/verify-public-receipt.mjs --expect mismatch"
Enter
Sleep 14s
