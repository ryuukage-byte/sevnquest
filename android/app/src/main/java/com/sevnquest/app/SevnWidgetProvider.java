package com.sevnquest.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.StyleSpan;
import android.view.View;
import android.widget.RemoteViews;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Widget layar utama SevnQuest: kosakata hari ini, tugas, dan streak. Isinya diambil dari snapshot terakhir
 * yang dikirim aplikasi (SevnWidgetPlugin); ketukan di mana pun membuka aplikasi.
 */
public class SevnWidgetProvider extends AppWidgetProvider {
    private static final String PREFS = "sevnquest_widget";
    private static final String KEY_SNAPSHOT = "snapshot";
    private static final int[] LINE_IDS = {
        R.id.w_l0, R.id.w_l1, R.id.w_l2, R.id.w_l3, R.id.w_l4, R.id.w_l5,
        R.id.w_l6, R.id.w_l7, R.id.w_l8, R.id.w_l9, R.id.w_l10, R.id.w_l11,
    };
    /** Tinggi tetap di luar daftar baris (padding + judul) dan tinggi satu baris, dalam dp. */
    private static final int CHROME_DP = 52;
    private static final int LINE_DP = 18;

    static void save(Context context, String json) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_SNAPSHOT, json).apply();
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, SevnWidgetProvider.class));
        for (int id : ids) update(context, manager, id);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) update(context, manager, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        update(context, manager, id);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent == null ? null : intent.getAction();
        // Hari/zona waktu berganti: segarkan agar widget tidak menampilkan data kemarin sebagai hari ini.
        if (Intent.ACTION_DATE_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)) {
            updateAll(context);
        }
    }

    private static void update(Context context, AppWidgetManager manager, int id) {
        Bundle options = manager.getAppWidgetOptions(id);
        int heightDp = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
        int budget = heightDp <= 0 ? 6 : Math.max(2, Math.min(LINE_IDS.length, (heightDp - CHROME_DP) / LINE_DP));

        String json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_SNAPSHOT, null);
        WidgetSnapshot snapshot = WidgetSnapshot.fromJson(json);
        boolean stale = snapshot != null && !snapshot.date.equals(today());

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_sevn);
        String stat = "";
        if (snapshot != null && snapshot.showStreak && !stale) {
            stat = snapshot.streak + " hari  Lv." + snapshot.level;
        } else if (snapshot != null && snapshot.showStreak) {
            stat = snapshot.streak + " hari";
        }
        views.setTextViewText(R.id.w_stat, stat);
        views.setViewVisibility(R.id.w_stat, stat.isEmpty() ? View.GONE : View.VISIBLE);

        List<WidgetComposer.Line> lines = WidgetComposer.compose(snapshot, stale, budget);
        for (int i = 0; i < LINE_IDS.length; i++) {
            if (i < lines.size()) {
                views.setTextViewText(LINE_IDS[i], render(context, lines.get(i)));
                views.setViewVisibility(LINE_IDS[i], View.VISIBLE);
            } else {
                views.setViewVisibility(LINE_IDS[i], View.GONE);
            }
        }

        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch != null) {
            PendingIntent pi = PendingIntent.getActivity(
                context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            views.setOnClickPendingIntent(R.id.w_root, pi);
        }
        manager.updateAppWidget(id, views);
    }

    private static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    private static CharSequence render(Context c, WidgetComposer.Line line) {
        int text = c.getColor(R.color.widget_text);
        int muted = c.getColor(R.color.widget_text_muted);
        int gold = c.getColor(R.color.widget_gold);
        int done = c.getColor(R.color.widget_done);
        SpannableStringBuilder sb = new SpannableStringBuilder();
        switch (line.kind) {
            case WidgetComposer.HEADER:
                append(sb, line.a, gold, true);
                if (!line.b.isEmpty()) append(sb, "  " + line.b, muted, false);
                break;
            case WidgetComposer.WORD:
                append(sb, line.a, text, true);
                if (!line.b.isEmpty()) append(sb, "  " + line.b, muted, false);
                if (!line.c.isEmpty()) append(sb, "  " + line.c, text, false);
                break;
            case WidgetComposer.TASK:
                append(sb, line.done ? "✓ " : "○ ", line.done ? done : muted, true);
                append(sb, line.a, line.done ? muted : text, false);
                append(sb, "  " + line.b, muted, false);
                break;
            default:
                append(sb, line.a, muted, false);
        }
        return sb;
    }

    private static void append(SpannableStringBuilder sb, String s, int color, boolean bold) {
        int start = sb.length();
        sb.append(s);
        sb.setSpan(new ForegroundColorSpan(color), start, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        if (bold) sb.setSpan(new StyleSpan(Typeface.BOLD), start, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }
}
