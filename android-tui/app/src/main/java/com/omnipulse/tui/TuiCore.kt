package com.omnipulse.tui

import org.json.JSONArray
import org.json.JSONObject
import java.net.URI

data class ParsedM3uChannel(
    val name: String,
    val groupTitle: String,
    val streamUrl: String,
)

data class SlashCommand(
    val name: String,
    val arg: String,
)

data class SearchVideoItem(
    val videoId: String,
    val title: String,
    val channelTitle: String,
    val description: String,
    val thumbnailUrl: String,
    val isLive: Boolean,
    val isShort: Boolean,
    val url: String,
    val publishedAt: String,
)

object TuiCore {
    fun isAllowedHttpUrl(rawUrl: String, allowLan: Boolean = false): Boolean {
        return try {
            val uri = URI(rawUrl.trim())
            val scheme = uri.scheme?.lowercase() ?: return false
            if (scheme != "http" && scheme != "https") return false
            val host = uri.host?.lowercase() ?: return false
            if (!allowLan) {
                if (host == "localhost" || host == "::1" || host.startsWith("127.") || host.startsWith("169.254.")) {
                    return false
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    fun parseM3u(rawText: String): List<ParsedM3uChannel> {
        val lines = rawText.lines().map { it.trim() }.filter { it.isNotEmpty() }
        val result = mutableListOf<ParsedM3uChannel>()
        var pendingName = "Live Channel"
        var pendingGroup = "General"
        var hasPending = false

        val groupRegex = Regex("""group-title="([^"]*)"""", RegexOption.IGNORE_CASE)

        for (line in lines) {
            if (line.startsWith("#EXTM3U", ignoreCase = true)) continue
            if (line.startsWith("#EXTINF", ignoreCase = true)) {
                val commaIdx = line.indexOf(',')
                pendingName = if (commaIdx >= 0) {
                    line.substring(commaIdx + 1).trim().ifEmpty { "Live Channel" }
                } else {
                    "Live Channel"
                }
                pendingGroup = groupRegex.find(line)?.groupValues?.getOrNull(1)?.trim()
                    ?.ifEmpty { "General" } ?: "General"
                hasPending = true
                continue
            }
            if (line.startsWith("#")) continue

            if (isAllowedHttpUrl(line, allowLan = true)) {
                result.add(
                    ParsedM3uChannel(
                        name = if (hasPending) pendingName else line.substringAfterLast('/').ifEmpty { "Stream" },
                        groupTitle = if (hasPending) pendingGroup else "General",
                        streamUrl = line,
                    ),
                )
            }
            hasPending = false
        }
        return result.take(500)
    }

    fun parseSlashCommand(input: String): SlashCommand? {
        val trimmed = input.trim()
        if (!trimmed.startsWith("/")) return null
        val body = trimmed.removePrefix("/").trim()
        if (body.isEmpty()) return SlashCommand("help", "")
        val spaceIdx = body.indexOf(' ')
        return if (spaceIdx < 0) {
            SlashCommand(body.lowercase(), "")
        } else {
            SlashCommand(
                name = body.substring(0, spaceIdx).lowercase(),
                arg = body.substring(spaceIdx + 1).trim(),
            )
        }
    }

    fun extractYouTubeVideoId(rawUrl: String): String? {
        return try {
            val uri = URI(rawUrl.trim())
            val host = uri.host?.lowercase() ?: return null
            val path = uri.path ?: ""
            when {
                host.contains("youtu.be") -> path.trim('/').take(11).takeIf { it.length == 11 }
                path.startsWith("/shorts/") -> path.removePrefix("/shorts/").substringBefore('/').takeIf { it.length == 11 }
                path.startsWith("/live/") -> path.removePrefix("/live/").substringBefore('/').takeIf { it.length == 11 }
                path.startsWith("/embed/") -> path.removePrefix("/embed/").substringBefore('/').takeIf { it.length == 11 }
                host.contains("youtube.com") -> {
                    val query = uri.rawQuery ?: ""
                    query.split("&")
                        .firstOrNull { it.startsWith("v=") }
                        ?.removePrefix("v=")
                        ?.take(11)
                        ?.takeIf { it.length == 11 }
                }
                else -> null
            }
        } catch (_: Exception) {
            null
        }
    }

    fun parseInvidiousSearchJson(jsonText: String, instanceOrigin: String): List<SearchVideoItem> {
        val out = mutableListOf<SearchVideoItem>()
        val trimmed = jsonText.trim()
        if (!trimmed.startsWith("[")) return out
        return try {
            val arr = JSONArray(trimmed)
            val cleanOrigin = instanceOrigin.trimEnd('/')
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val type = obj.optString("type", "video")
                if (type.isNotEmpty() && type != "video") continue
                val videoId = obj.optString("videoId", "").trim()
                val title = obj.optString("title", "").trim()
                if (videoId.isEmpty() || title.isEmpty()) continue
                val author = obj.optString("author", "YouTube Creator").ifEmpty { "YouTube Creator" }
                val desc = obj.optString("description", "").trim()
                val liveNow = obj.optBoolean("liveNow", false)
                val lengthSeconds = obj.optInt("lengthSeconds", 0)
                val isShort = (!liveNow && lengthSeconds in 1..62) || title.contains("#short", ignoreCase = true)

                var thumb = ""
                val thumbs = obj.optJSONArray("videoThumbnails")
                if (thumbs != null && thumbs.length() > 0) {
                    for (t in 0 until thumbs.length()) {
                        val item = thumbs.optJSONObject(t) ?: continue
                        val q = item.optString("quality", "")
                        if (q == "high" || q == "medium" || thumb.isEmpty()) {
                            thumb = item.optString("url", "")
                        }
                    }
                }
                if (thumb.startsWith("/")) {
                    thumb = "$cleanOrigin$thumb"
                }
                if (!thumb.startsWith("http://") && !thumb.startsWith("https://")) {
                    thumb = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
                }

                out.add(
                    SearchVideoItem(
                        videoId = videoId,
                        title = title,
                        channelTitle = author,
                        description = desc,
                        thumbnailUrl = thumb,
                        isLive = liveNow,
                        isShort = isShort,
                        url = "https://www.youtube.com/watch?v=$videoId",
                        publishedAt = "Live Search",
                    ),
                )
            }
            out
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun parseYouTubeHtmlSearch(htmlText: String): List<SearchVideoItem> {
        val marker = "var ytInitialData = "
        val start = htmlText.indexOf(marker)
        if (start < 0) return emptyList()
        val end = htmlText.indexOf(";</script>", start)
        if (end <= start) return emptyList()
        return parseYouTubeInnertubeJson(htmlText.substring(start + marker.length, end))
    }

    fun parseYouTubeInnertubeJson(jsonStr: String): List<SearchVideoItem> {
        val trimmed = jsonStr.trim()
        if (!trimmed.startsWith("{")) return emptyList()
        val out = mutableListOf<SearchVideoItem>()
        return try {
            val root = JSONObject(trimmed)
            val seen = HashSet<String>()
            val stack = ArrayDeque<Any>()
            stack.addLast(root)

            while (stack.isNotEmpty() && out.size < 20) {
                val curr = stack.removeLast()
                when (curr) {
                    is JSONArray -> {
                        for (i in curr.length() - 1 downTo 0) {
                            val el = curr.opt(i)
                            if (el is JSONObject || el is JSONArray) stack.addLast(el)
                        }
                    }
                    is JSONObject -> {
                        val v = curr.optJSONObject("videoRenderer")
                        if (v != null) {
                            val videoId = v.optString("videoId", "").trim()
                            if (videoId.isNotEmpty() && seen.add(videoId)) {
                                val titleRuns = v.optJSONObject("title")?.optJSONArray("runs")
                                val title = buildString {
                                    if (titleRuns != null) {
                                        for (i in 0 until titleRuns.length()) {
                                            append(titleRuns.optJSONObject(i)?.optString("text", "") ?: "")
                                        }
                                    }
                                }.trim()
                                val author = v.optJSONObject("ownerText")
                                    ?.optJSONArray("runs")
                                    ?.optJSONObject(0)
                                    ?.optString("text", "YouTube Creator")
                                    ?: "YouTube Creator"
                                val thumbs = v.optJSONObject("thumbnail")?.optJSONArray("thumbnails")
                                var thumbUrl = if (thumbs != null && thumbs.length() > 0) {
                                    thumbs.optJSONObject(thumbs.length() - 1)?.optString("url", "") ?: ""
                                } else ""
                                if (thumbUrl.startsWith("//")) thumbUrl = "https:$thumbUrl"
                                if (thumbUrl.isEmpty()) thumbUrl = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
                                val badgesText = v.optJSONArray("badges")?.toString() ?: ""
                                val isLive = badgesText.contains("BADGE_STYLE_TYPE_LIVE_NOW")
                                if (title.isNotEmpty()) {
                                    out.add(
                                        SearchVideoItem(
                                            videoId = videoId,
                                            title = title,
                                            channelTitle = author,
                                            description = "",
                                            thumbnailUrl = thumbUrl,
                                            isLive = isLive,
                                            isShort = title.contains("#short", ignoreCase = true),
                                            url = "https://www.youtube.com/watch?v=$videoId",
                                            publishedAt = "Direct Search",
                                        ),
                                    )
                                }
                            }
                        } else {
                            val keys = curr.keys()
                            while (keys.hasNext()) {
                                val child = curr.opt(keys.next())
                                if (child is JSONObject || child is JSONArray) stack.addLast(child)
                            }
                        }
                    }
                }
            }
            out
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun parseYouTubeAtomFeed(xmlText: String): List<SearchVideoItem> {
        val out = mutableListOf<SearchVideoItem>()
        val feedAuthor = Regex("""<feed[^>]*>[\s\S]*?<author>\s*<name>([^<]+)</name>""")
            .find(xmlText)?.groupValues?.getOrNull(1)?.trim() ?: "YouTube Channel"
        val entryRegex = Regex("""<entry>([\s\S]*?)</entry>""")
        for (match in entryRegex.findAll(xmlText)) {
            val block = match.groupValues[1]
            val videoId = Regex("""<yt:videoId>([^<]+)</yt:videoId>""").find(block)?.groupValues?.getOrNull(1)?.trim() ?: continue
            val rawTitle = Regex("""<title>([^<]+)</title>""").find(block)?.groupValues?.getOrNull(1)?.trim() ?: continue
            val title = rawTitle
                .replace("&amp;", "&")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
            val author = Regex("""<name>([^<]+)</name>""").find(block)?.groupValues?.getOrNull(1)?.trim() ?: feedAuthor
            val published = Regex("""<published>([^<]+)</published>""").find(block)?.groupValues?.getOrNull(1)?.trim() ?: ""
            out.add(
                SearchVideoItem(
                    videoId = videoId,
                    title = title,
                    channelTitle = author,
                    description = "YouTube RSS Subscription",
                    thumbnailUrl = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
                    isLive = false,
                    isShort = title.contains("#short", ignoreCase = true),
                    url = "https://www.youtube.com/watch?v=$videoId",
                    publishedAt = published,
                ),
            )
            if (out.size >= 15) break
        }
        return out
    }

    fun searchItemsToJsonArray(items: List<SearchVideoItem>): JSONArray {
        val arr = JSONArray()
        for (item in items) {
            arr.put(
                JSONObject().apply {
                    put("videoId", item.videoId)
                    put("title", item.title)
                    put("channelTitle", item.channelTitle)
                    put("description", item.description)
                    put("thumbnailUrl", item.thumbnailUrl)
                    put("isLive", item.isLive)
                    put("isShort", item.isShort)
                    put("url", item.url)
                    put("publishedAt", item.publishedAt)
                },
            )
        }
        return arr
    }
}
