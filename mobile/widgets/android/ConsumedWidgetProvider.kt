package com.consumed.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject

/**
 * Android home-screen widget (M9).
 * Reads the JSON snapshot saved in SharedPreferences ("consumed_widget")
 * and shows what is currently in progress plus this month's finished count.
 */
class ConsumedWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT, null)
        val parsed = parseSnapshot(raw)

        for (widgetId in appWidgetIds) {
            val layoutId = context.resources.getIdentifier("consumed_widget", "layout", context.packageName)
            val views = RemoteViews(context.packageName, layoutId)

            val summaryId = context.resources.getIdentifier("widget_summary", "id", context.packageName)
            val labelId = context.resources.getIdentifier("widget_label", "id", context.packageName)
            val titleId = context.resources.getIdentifier("widget_title", "id", context.packageName)
            val addId = context.resources.getIdentifier("widget_add", "id", context.packageName)

            views.setTextViewText(summaryId, parsed.summary)
            views.setTextViewText(labelId, parsed.label)
            views.setTextViewText(titleId, parsed.primaryTitle)

            val addIntent = Intent(Intent.ACTION_VIEW, Uri.parse("consumed://add"))
            val pending = PendingIntent.getActivity(
                context,
                0,
                addIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(addId, pending)

            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }

    private data class DisplayData(
        val summary: String,
        val label: String,
        val primaryTitle: String
    )

    private fun parseSnapshot(raw: String?): DisplayData {
        if (raw.isNullOrBlank()) {
            return DisplayData("This month: 0 items", "On the go", "Open consumed to update")
        }
        return try {
            val json = JSONObject(raw)
            val summary = json.optString("summary", "consumed")
            val inProgress = json.optJSONArray("inProgress")
            if (inProgress != null && inProgress.length() > 0) {
                val first = inProgress.getJSONObject(0)
                val icon = first.optString("icon", "")
                val title = first.optString("title", "")
                DisplayData(summary, "On the go", "$icon $title".trim())
            } else {
                val latest = json.optJSONObject("latestFinished")
                if (latest != null) {
                    val icon = latest.optString("icon", "")
                    val title = latest.optString("title", "")
                    DisplayData(summary, "Last finished", "$icon $title".trim())
                } else {
                    DisplayData(summary, "Your library", "Nothing finished yet")
                }
            }
        } catch (_: Exception) {
            DisplayData("consumed", "Your library", "Open consumed to update")
        }
    }

    companion object {
        const val PREFS_NAME = "consumed_widget"
        const val KEY_SNAPSHOT = "snapshot"
    }
}
