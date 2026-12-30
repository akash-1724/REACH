package org.reach.mobile

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import org.junit.Rule
import org.junit.Test

class LaunchTest {
    @get:Rule
    val activity = createAndroidComposeRule<MainActivity>()

    @Test
    fun launchShowsReachBrand() {
        val name = activity.activity.getString(R.string.app_name)
        activity.onNodeWithText(name).assertIsDisplayed()
    }
}
