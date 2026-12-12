package com.omnipulse.tui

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
}
