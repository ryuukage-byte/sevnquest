package com.sevnquest.app;

import java.util.ArrayList;
import java.util.List;

/**
 * Menyusun baris-baris widget dari snapshot sesuai anggaran baris (tinggi widget). Murni Java, tanpa Android.
 * Bagian kosakata dan tugas saling berbagi ruang; masing-masing minimal satu baris bila aktif.
 */
final class WidgetComposer {
    static final int HEADER = 0;
    static final int WORD = 1;
    static final int TASK = 2;
    static final int NOTE = 3;

    static final int MAX_TASKS = 5;

    static final class Line {
        final int kind;
        final String a;
        final String b;
        final String c;
        final boolean done;

        Line(int kind, String a, String b, String c, boolean done) {
            this.kind = kind;
            this.a = a;
            this.b = b;
            this.c = c;
            this.done = done;
        }
    }

    private WidgetComposer() {}

    static List<Line> compose(WidgetSnapshot s, boolean stale, int budget) {
        List<Line> out = new ArrayList<>();
        if (budget <= 0) return out;
        if (s == null) {
            out.add(note("Buka SevnQuest untuk menyiapkan widget"));
            return out;
        }
        if (stale) {
            out.add(note("Buka SevnQuest untuk memperbarui hari ini"));
            return out;
        }

        boolean kos = s.showKosakata;
        boolean tug = s.showTugas;
        int headers = (kos ? 1 : 0) + (tug ? 1 : 0);
        int wordLines = kos ? Math.max(1, s.words.size()) : 0;
        int taskLines = tug ? Math.max(1, Math.min(MAX_TASKS, s.tasks.size())) : 0;

        // Bagikan ruang: kurangi bagian yang lebih panjang lebih dulu, sisakan minimal 1 baris per bagian.
        while (headers + wordLines + taskLines > budget) {
            if (wordLines >= taskLines && wordLines > 1) wordLines--;
            else if (taskLines > 1) taskLines--;
            else if (wordLines > 1) wordLines--;
            else break;
        }

        if (kos) {
            out.add(new Line(HEADER, "KOSAKATA HARI INI", "", "", false));
            if (s.words.isEmpty()) {
                out.add(note("Buka SevnQuest untuk memuat kosakata"));
            } else {
                for (int i = 0; i < wordLines; i++) {
                    WidgetSnapshot.Word w = s.words.get(i);
                    out.add(new Line(WORD, w.word, w.reading, s.showMeaning ? w.meaning : "", false));
                }
            }
        }
        if (tug) {
            String progress = s.taskTotal > 0 ? s.taskDone + "/" + s.taskTotal : "";
            out.add(new Line(HEADER, "TUGAS HARI INI", progress, "", false));
            if (s.tasks.isEmpty()) {
                out.add(note("Belum ada tugas hari ini"));
            } else {
                for (int i = 0; i < taskLines; i++) {
                    WidgetSnapshot.Task t = s.tasks.get(i);
                    out.add(new Line(TASK, t.label, t.done + "/" + t.total, "", t.total > 0 && t.done >= t.total));
                }
            }
        }
        while (out.size() > budget) out.remove(out.size() - 1);
        return out;
    }

    private static Line note(String text) {
        return new Line(NOTE, text, "", "", false);
    }
}
