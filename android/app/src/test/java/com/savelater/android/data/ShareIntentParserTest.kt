package com.savelater.android.data

import org.junit.Assert.assertEquals
import org.junit.Test

class ShareIntentParserTest {
    @Test
    fun extractFirstUrl_handlesInstagramShareText() {
        val shared = "Check out this trek reel https://www.instagram.com/reel/C99demo/ on Instagram"
        assertEquals("https://www.instagram.com/reel/C99demo/", ShareIntentParser.extractFirstUrl(shared))
    }

    @Test
    fun inferCaptureType_classifiesImageLinkAndText() {
        assertEquals(CaptureType.IMAGE, ShareIntentParser.inferCaptureType(true, "", ""))
        assertEquals(
            CaptureType.LINK,
            ShareIntentParser.inferCaptureType(false, "https://example.com", "https://example.com")
        )
        assertEquals(
            CaptureType.TEXT,
            ShareIntentParser.inferCaptureType(false, "", "Remember to buy trekking poles")
        )
    }
}
