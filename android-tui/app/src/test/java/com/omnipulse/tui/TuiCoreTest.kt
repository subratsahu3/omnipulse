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
}
