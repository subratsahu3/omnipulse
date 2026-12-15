package com.omnipulse.tui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TuiCoreTest {
    @Test
    fun parseM3uExtractsChannelsAndFiltersUnsafeSchemes() {
        val sample = """
            #EXTM3U
            #EXTINF:-1 group-title="Science",NASA TV Public
            https://ntv1.akamaized.net/hls/live/2014075/NASA-NTV1-HLS/master.m3u8
            #EXTINF:-1 group-title="Bad",Local File
            file:///etc/passwd
        """.trimIndent()

        val channels = TuiCore.parseM3u(sample)
        assertEquals(1, channels.size)
        assertEquals("NASA TV Public", channels[0].name)
        assertEquals("Science", channels[0].groupTitle)
    }

    @Test
    fun parseSlashCommandSplitsNameAndArgument() {
        assertNull(TuiCore.parseSlashCommand("normal search"))
        val themeCmd = TuiCore.parseSlashCommand("/theme dracula")
        assertEquals("theme", themeCmd?.name)
        assertEquals("dracula", themeCmd?.arg)

        val m3uCmd = TuiCore.parseSlashCommand("/m3u")
        assertEquals("m3u", m3uCmd?.name)
        assertEquals("", m3uCmd?.arg)
    }

    @Test
    fun urlValidatorAllowsHttpAndRejectsJavascriptScheme() {
        assertTrue(TuiCore.isAllowedHttpUrl("https://example.com/stream.m3u8"))
        assertTrue(TuiCore.isAllowedHttpUrl("http://192.168.1.50:3010", allowLan = true))
        assertFalse(TuiCore.isAllowedHttpUrl("javascript:alert(1)", allowLan = true))
    }

    @Test
    fun parseInvidiousAndAtomFeedExtractCleanVideos() {
        val invidiousJson = """
            [
              { "type": "channel", "author": "Skip" },
              {
                "type": "video",
                "videoId": "aqz-KE-bpKQ",
                "title": "Big Buck Bunny 4K",
                "author": "Blender Foundation",
                "description": "Open movie",
                "liveNow": false,
                "lengthSeconds": 630,
                "videoThumbnails": [{ "quality": "high", "url": "/vi/aqz-KE-bpKQ/hqdefault.jpg" }]
              }
            ]
        """.trimIndent()
        val parsed = TuiCore.parseInvidiousSearchJson(invidiousJson, "https://invidious.example.org")
        assertEquals(1, parsed.size)
        assertEquals("aqz-KE-bpKQ", parsed[0].videoId)
        assertEquals("https://invidious.example.org/vi/aqz-KE-bpKQ/hqdefault.jpg", parsed[0].thumbnailUrl)

        val atomXml = """
            <feed><author><name>Fireship</name></author>
            <entry><yt:videoId>xyz12345678</yt:videoId><title>TypeScript &amp; Kotlin</title><published>2026-12-10T00:00:00Z</published></entry>
            </feed>
        """.trimIndent()
        val rssItems = TuiCore.parseYouTubeAtomFeed(atomXml)
        assertEquals(1, rssItems.size)
        assertEquals("TypeScript & Kotlin", rssItems[0].title)
        assertEquals("Fireship", rssItems[0].channelTitle)

        assertEquals("aqz-KE-bpKQ", TuiCore.extractYouTubeVideoId("https://youtu.be/aqz-KE-bpKQ"))
        assertEquals("xyz12345678", TuiCore.extractYouTubeVideoId("https://www.youtube.com/shorts/xyz12345678"))

        val innertube = """
            {"contents":{"section":{"videoRenderer":{"videoId":"6FB8Xhr3Q9Y","title":{"runs":[{"text":"Fast Innertube Recipe"}]},"ownerText":{"runs":[{"text":"Chef Lab"}]},"thumbnail":{"thumbnails":[{"url":"https://i.ytimg.com/vi/6FB8Xhr3Q9Y/hqdefault.jpg"}]}}}}}
        """.trimIndent()
        val parsedYt = TuiCore.parseYouTubeInnertubeJson(innertube)
        assertEquals(1, parsedYt.size)
        assertEquals("Fast Innertube Recipe", parsedYt[0].title)

        // Malformed / HTML error responses must never throw uncaught exceptions
        assertEquals(0, TuiCore.parseInvidiousSearchJson("<html>502 Bad Gateway</html>", "https://example.org").size)
        assertEquals(0, TuiCore.parseInvidiousSearchJson("{\"error\":\"rate limited\"}", "https://example.org").size)
        assertEquals(0, TuiCore.parseYouTubeInnertubeJson("not-json").size)
    }
}
