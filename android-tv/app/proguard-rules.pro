-keepattributes *Annotation*
-dontwarn okhttp3.**
-dontwarn javax.annotation.**

# Keep Media3 reflection classes used by HLS/DASH builders
-keep class androidx.media3.exoplayer.hls.HlsMediaSource$Factory { <init>(...); }
-keep class androidx.media3.exoplayer.dash.DashMediaSource$Factory { <init>(...); }
