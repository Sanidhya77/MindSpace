package com.savelater.android.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Original 3x3 dot-grid motif matching the MindSpace web mark.
 */
@Composable
fun MindSpaceDotMark(size: Dp = 28.dp) {
    Surface(
        modifier = Modifier.size(size),
        shape = RoundedCornerShape(7.dp),
        color = SurfaceWhite,
        border = BorderStroke(1.dp, HairlineBorder)
    ) {
        Canvas(modifier = Modifier.padding(5.dp)) {
            val stepX = this.size.width / 2f
            val stepY = this.size.height / 2f
            val radius = (this.size.minDimension * 0.115f).coerceAtLeast(1.8f)

            for (row in 0..2) {
                for (col in 0..2) {
                    val color = when {
                        col == 2 && (row == 0 || row == 1) -> SignalOrange
                        (row == 1 && col == 1) || (row == 2 && col == 2) -> InkSecondary
                        else -> InkPrimary
                    }
                    drawCircle(
                        color = color,
                        radius = radius,
                        center = Offset(col * stepX, row * stepY)
                    )
                }
            }
        }
    }
}
