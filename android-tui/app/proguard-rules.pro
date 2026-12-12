# Keep JS bridge methods
-keepclassmembers class com.omnipulse.tui.MainActivity$AndroidTuiBridge {
    @android.webkit.JavascriptInterface <methods>;
}
