#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
#  Claude Code CLI - Quick Command Menu
#  Compatible: macOS / Linux (bash 3.2+)
# ═══════════════════════════════════════════════════════════════

set -e

CYAN='\033[96m'
GREEN='\033[92m'
YELLOW='\033[93m'
RED='\033[91m'
MAGENTA='\033[95m'
BOLD='\033[1m'
DIM='\033[2m'
RST='\033[0m'

print_banner() {
    echo -e "
${CYAN}${BOLD}╔══════════════════════════════════════════════════════╗
║                                                      ║
║   ██████╗██╗      █████╗ ██╗   ██╗██████╗ ███████╗   ║
║  ██╔════╝██║     ██╔══██╗██║   ██║██╔══██╗██╔════╝   ║
║  ██║     ██║     ███████║██║   ██║██║  ██║█████╗     ║
║  ██║     ██║     ██╔══██║██║   ██║██║  ██║██╔══╝     ║
║  ╚██████╗███████╗██║  ██║╚██████╔╝██████╔╝███████╗   ║
║   ╚═════╝╚══════╝╚═╝  ╚═╝ ╚═════╝ ╚═════╝ ╚══════╝   ║
║               ${MAGENTA}C O D E   C L I${CYAN}                    ║
╚══════════════════════════════════════════════════════╝${RST}
"
}

print_menu() {
    echo -e "  ${BOLD}${MAGENTA}── Skip Permissions ──${RST}"
    echo -e "    ${GREEN}1${RST}  claude --dangerously-skip-permissions"
    echo -e "    ${GREEN}2${RST}  claude --dangerously-skip-permissions -c  ${DIM}(continue)${RST}"
    echo -e "    ${GREEN}3${RST}  claude --dangerously-skip-permissions -r  ${DIM}(resume)${RST}"
    echo ""
    echo -e "  ${BOLD}${MAGENTA}── Permission Mode ──${RST}"
    echo -e "    ${GREEN}4${RST}  claude --permission-mode <mode>"
    echo -e "    ${GREEN}5${RST}  claude --permission-mode <mode> -c       ${DIM}(continue)${RST}"
    echo -e "    ${GREEN}6${RST}  claude --permission-mode <mode> -r       ${DIM}(resume)${RST}"
    echo ""
    echo -e "  ${BOLD}${MAGENTA}── Maintenance ──${RST}"
    echo -e "    ${GREEN}7${RST}  claude mcp list"
    echo -e "    ${GREEN}8${RST}  claude update"
    echo ""
    echo -e "    ${RED}q${RST}  Quit"
    echo ""
}

select_permission_mode() {
    echo ""
    echo -e "  ${BOLD}Select permission mode:${RST}"
    echo -e "    ${GREEN}a${RST}  acceptEdits"
    echo -e "    ${GREEN}b${RST}  bypassPermissions"
    echo -e "    ${GREEN}c${RST}  default"
    echo -e "    ${GREEN}d${RST}  dontAsk"
    echo -e "    ${GREEN}e${RST}  plan"
    echo -e "    ${GREEN}f${RST}  auto"
    echo ""
    read -r -p "  Choice [a-f]: " mode_choice
    case "$mode_choice" in
        a) MODE="acceptEdits" ;;
        b) MODE="bypassPermissions" ;;
        c) MODE="default" ;;
        d) MODE="dontAsk" ;;
        e) MODE="plan" ;;
        f) MODE="auto" ;;
        *) MODE="" ;;
    esac
}

confirm_and_run() {
    local cmd="$1"
    echo ""
    echo -e "  ${YELLOW}▶ ${BOLD}${cmd}${RST}"
    echo ""
    read -r -p "  Execute? [Y/n]: " yn
    case "$yn" in
        [nN]|[nN][oO]) echo -e "  ${DIM}Cancelled.${RST}"; return ;;
    esac
    echo -e "  ${DIM}────────────────────────────────────────────${RST}"
    echo ""
    eval "$cmd"
}

pause() {
    echo ""
    read -r -p "  Press Enter to return to menu..." _
}

trap 'echo -e "\n\n  ${DIM}Bye! 👋${RST}\n"; exit 0' INT

while true; do
    clear
    print_banner
    print_menu
    read -r -p "  Enter choice: " choice

    case "$choice" in
        1)
            confirm_and_run "claude --dangerously-skip-permissions"
            ;;
        2)
            confirm_and_run "claude --dangerously-skip-permissions -c"
            ;;
        3)
            confirm_and_run "claude --dangerously-skip-permissions -r"
            ;;
        4)
            select_permission_mode
            [[ -z "$MODE" ]] && echo -e "  ${RED}Invalid choice.${RST}" && pause && continue
            confirm_and_run "claude --permission-mode $MODE"
            ;;
        5)
            select_permission_mode
            [[ -z "$MODE" ]] && echo -e "  ${RED}Invalid choice.${RST}" && pause && continue
            confirm_and_run "claude --permission-mode $MODE -c"
            ;;
        6)
            select_permission_mode
            [[ -z "$MODE" ]] && echo -e "  ${RED}Invalid choice.${RST}" && pause && continue
            confirm_and_run "claude --permission-mode $MODE -r"
            ;;
        7)
            confirm_and_run "claude mcp list"
            ;;
        8)
            confirm_and_run "claude update"
            ;;
        q|Q|quit|exit)
            echo -e "\n  ${DIM}Bye! 👋${RST}\n"
            exit 0
            ;;
        *)
            echo -e "  ${RED}Invalid choice.${RST}"
            ;;
    esac
    pause
done
