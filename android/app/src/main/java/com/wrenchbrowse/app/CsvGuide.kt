package com.wrenchbrowse.app

data class CsvGuideStep(val title: String, val detail: String)

/** One browser's Android export instructions. [mobileExport] is true only where the phone app can export a CSV itself. */
data class CsvGuideBrowser(
    val id: String,
    val name: String,
    val mobileExport: Boolean,
    val summary: String,
    val steps: List<CsvGuideStep>,
)

/**
 * Local-only guidance for moving saved passwords into WrenchBrowse on Android. No browser can be
 * read directly because Android sandboxes app data, so the guide explains each browser's own CSV
 * export (or the desktop workaround where the mobile app has no export) and how to import the CSV
 * with the system file picker.
 */
object CsvGuide {
    const val WARNING =
        "An exported CSV file is NOT encrypted — anyone who opens it can read every password. Import it right away, then delete the CSV from your phone and empty the Trash or Recycle Bin."

    val BROWSERS: List<CsvGuideBrowser> = listOf(
        CsvGuideBrowser(
            id = "chrome",
            name = "Google Chrome",
            mobileExport = true,
            summary = "Chrome on Android can export saved passwords from Google Password Manager.",
            steps = listOf(
                CsvGuideStep("Open Password Manager", "In Chrome tap ⋮ → Settings → Password Manager (or Google Password Manager)."),
                CsvGuideStep("Open settings", "Tap the Settings gear at the top of Password Manager, then choose Export passwords."),
                CsvGuideStep("Verify and save", "Confirm with your screen lock. Chrome saves a CSV file such as chrome-passwords.csv in Downloads."),
            ),
        ),
        CsvGuideBrowser(
            id = "brave",
            name = "Brave",
            mobileExport = true,
            summary = "Brave on Android can export saved passwords from Brave Password Manager.",
            steps = listOf(
                CsvGuideStep("Open Brave Password Manager", "Tap the Brave menu ⋮ → Brave Password Manager."),
                CsvGuideStep("Open the overflow menu", "Tap the ⋮ button in the top-right corner of Password Manager."),
                CsvGuideStep("Export passwords", "Choose Export passwords, confirm, and save the CSV file it creates on your device."),
            ),
        ),
        CsvGuideBrowser(
            id = "edge",
            name = "Microsoft Edge",
            mobileExport = false,
            summary = "Edge for Android has no password export. Export from Edge on a computer, then move the CSV to your phone.",
            steps = listOf(
                CsvGuideStep("On a computer", "Open Edge → Settings → Profiles → Passwords, tap the ⋮ next to Saved passwords and choose Export passwords."),
                CsvGuideStep("Copy the file", "Save the CSV, then transfer it to your phone with a USB cable or your own private storage. Don't email it to yourself."),
            ),
        ),
        CsvGuideBrowser(
            id = "firefox",
            name = "Mozilla Firefox",
            mobileExport = false,
            summary = "Firefox for Android has no password export. Sync with Firefox on a computer and export there.",
            steps = listOf(
                CsvGuideStep("On a computer", "Open Firefox → Passwords (about:logins), tap the ⋮ menu and choose Export logins…"),
                CsvGuideStep("Copy the file", "Save the CSV, then transfer it to your phone over USB or your own private storage. Don't leave it in a shared folder."),
            ),
        ),
        CsvGuideBrowser(
            id = "vivaldi",
            name = "Vivaldi",
            mobileExport = false,
            summary = "Vivaldi for Android has no password export. Export from Vivaldi on a computer and transfer the file.",
            steps = listOf(
                CsvGuideStep("On a computer", "Open Vivaldi → Settings → Privacy → Passwords, tap the ⋮ menu and choose Export passwords."),
                CsvGuideStep("Copy the file", "Save the CSV, then move it to your phone over USB or your own private storage."),
            ),
        ),
        CsvGuideBrowser(
            id = "opera",
            name = "Opera",
            mobileExport = false,
            summary = "Opera for Android has no password export. Export from Opera on a computer and transfer the file.",
            steps = listOf(
                CsvGuideStep("On a computer", "Open Opera → Settings → Passwords, open the ⋮ menu and choose Export passwords."),
                CsvGuideStep("Copy the file", "Save the CSV, then move it to your phone over USB or your own private storage."),
            ),
        ),
    )

    val IMPORT_STEPS: List<CsvGuideStep> = listOf(
        CsvGuideStep("Save the CSV on this phone", "Put the exported .csv file in Downloads or another folder the Files app can open."),
        CsvGuideStep("Open Passwords in WrenchBrowse", "Tap ⋮ → 🔑 Passwords, then unlock your vault or create one."),
        CsvGuideStep("Import CSV", "Tap Import CSV, pick the .csv file and wait for the result message. The file is read on this device only — nothing is uploaded."),
        CsvGuideStep("Delete the CSV", "After importing, delete the file from Downloads or Files and empty the Trash or Recycle Bin. The CSV was plain text."),
        CsvGuideStep("Check your logins", "Review the imported entries. Duplicate logins are skipped, and you can edit or delete any entry later."),
    )

    val NOTES: List<String> = listOf(
        "WrenchBrowse reads the CSV columns url, username and password (plus optional name and note), the same format Chrome, Edge, Brave and Firefox export.",
        "Android keeps every app's data private, so WrenchBrowse cannot read another browser directly — exporting a CSV from that browser is the supported way to move passwords.",
        "If you use the browser's sync, your passwords stay in that browser's account until you delete it there. Importing into WrenchBrowse does not remove them from the old browser.",
    )

    private val BROWSER_IDS = setOf("chrome", "brave", "edge", "firefox", "vivaldi", "opera")

    fun browser(id: String): CsvGuideBrowser? = BROWSERS.firstOrNull { it.id == id }

    /** Plain-text rendering shown in the Android guide dialog. */
    fun plainText(): String {
        val sb = StringBuilder()
        sb.append("⚠ ").append(WARNING).append("\n\n")
        sb.append("EXPORT FROM YOUR OLD BROWSER\n")
        for (b in BROWSERS) {
            sb.append("\n").append(b.name)
            sb.append(if (b.mobileExport) " (on this phone)" else " (desktop only)").append("\n")
            sb.append(b.summary).append("\n")
            for ((i, s) in b.steps.withIndex()) {
                sb.append("  ${i + 1}. ${s.title}: ${s.detail}\n")
            }
        }
        sb.append("\nIMPORT INTO WRENCHBROWSE\n")
        for ((i, s) in IMPORT_STEPS.withIndex()) {
            sb.append("${i + 1}. ${s.title}: ${s.detail}\n")
        }
        sb.append("\nGOOD TO KNOW\n")
        for (n in NOTES) sb.append("• ").append(n).append("\n")
        return sb.toString().trimEnd() + "\n"
    }

    fun coversAllSupportedBrowsers(): Boolean = BROWSERS.map { it.id }.toSet() == BROWSER_IDS
}
