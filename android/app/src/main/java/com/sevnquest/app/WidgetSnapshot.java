package com.sevnquest.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Ringkasan yang dikirim aplikasi web (src/engine/widget/widgetSnapshot.ts). Widget hanya menampilkannya:
 * tanpa jaringan dan tanpa login. Kelas ini sengaja berupa data biasa agar mudah diuji.
 */
final class WidgetSnapshot {
    static final class Word {
        final String word;
        final String reading;
        final String meaning;

        Word(String word, String reading, String meaning) {
            this.word = word;
            this.reading = reading;
            this.meaning = meaning;
        }
    }

    static final class Task {
        final String label;
        final int done;
        final int total;

        Task(String label, int done, int total) {
            this.label = label;
            this.done = done;
            this.total = total;
        }
    }

    String date = "";
    boolean showKosakata = true;
    boolean showTugas = true;
    boolean showStreak = true;
    boolean showMeaning = true;
    int streak;
    int level = 1;
    int taskDone;
    int taskTotal;
    final List<Word> words = new ArrayList<>();
    final List<Task> tasks = new ArrayList<>();

    /** Mengembalikan null bila JSON rusak/kosong (widget lalu menampilkan ajakan membuka aplikasi). */
    static WidgetSnapshot fromJson(String json) {
        if (json == null || json.isEmpty()) return null;
        try {
            JSONObject o = new JSONObject(json);
            WidgetSnapshot s = new WidgetSnapshot();
            s.date = o.optString("date", "");
            JSONObject show = o.optJSONObject("show");
            if (show != null) {
                s.showKosakata = show.optBoolean("kosakata", true);
                s.showTugas = show.optBoolean("tugas", true);
                s.showStreak = show.optBoolean("streak", true);
            }
            s.showMeaning = o.optBoolean("meaning", true);
            s.streak = o.optInt("streak", 0);
            s.level = o.optInt("level", 1);
            s.taskDone = o.optInt("taskDone", 0);
            s.taskTotal = o.optInt("taskTotal", 0);
            JSONArray words = o.optJSONArray("words");
            for (int i = 0; words != null && i < words.length(); i++) {
                JSONObject w = words.optJSONObject(i);
                if (w != null) s.words.add(new Word(w.optString("w"), w.optString("r"), w.optString("m")));
            }
            JSONArray tasks = o.optJSONArray("tasks");
            for (int i = 0; tasks != null && i < tasks.length(); i++) {
                JSONObject t = tasks.optJSONObject(i);
                if (t != null) s.tasks.add(new Task(t.optString("l"), t.optInt("d"), t.optInt("t")));
            }
            return s;
        } catch (Exception e) {
            return null;
        }
    }
}
