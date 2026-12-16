package com.sevnquest.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.junit.Test;

public class WidgetComposerTest {
    private static WidgetSnapshot snap(int words, int tasks) {
        WidgetSnapshot s = new WidgetSnapshot();
        s.date = "2026-12-16";
        for (int i = 0; i < words; i++) s.words.add(new WidgetSnapshot.Word("語" + i, "ご" + i, "arti " + i));
        for (int i = 0; i < tasks; i++) s.tasks.add(new WidgetSnapshot.Task("Tugas " + i, i, 3));
        s.taskTotal = tasks;
        return s;
    }

    @Test
    public void snapshotKosongMengajakMembukaAplikasi() {
        List<WidgetComposer.Line> out = WidgetComposer.compose(null, false, 6);
        assertEquals(1, out.size());
        assertEquals(WidgetComposer.NOTE, out.get(0).kind);
    }

    @Test
    public void dataKemarinHanyaMenampilkanCatatan() {
        List<WidgetComposer.Line> out = WidgetComposer.compose(snap(3, 2), true, 12);
        assertEquals(1, out.size());
        assertEquals(WidgetComposer.NOTE, out.get(0).kind);
    }

    @Test
    public void ruangLegaMenampilkanSemua() {
        List<WidgetComposer.Line> out = WidgetComposer.compose(snap(3, 2), false, 12);
        assertEquals(2 + 3 + 2, out.size());
        assertEquals(WidgetComposer.HEADER, out.get(0).kind);
        assertEquals(WidgetComposer.WORD, out.get(1).kind);
    }

    @Test
    public void ruangSempitDibagiDanTidakMelebihiAnggaran() {
        for (int budget = 1; budget <= 12; budget++) {
            List<WidgetComposer.Line> out = WidgetComposer.compose(snap(5, 5), false, budget);
            assertTrue("budget " + budget, out.size() <= budget);
        }
        List<WidgetComposer.Line> out = WidgetComposer.compose(snap(5, 5), false, 6);
        int words = 0;
        int tasks = 0;
        for (WidgetComposer.Line l : out) {
            if (l.kind == WidgetComposer.WORD) words++;
            if (l.kind == WidgetComposer.TASK) tasks++;
        }
        assertTrue("kosakata dapat jatah", words >= 1);
        assertTrue("tugas dapat jatah", tasks >= 1);
    }

    @Test
    public void bagianYangDimatikanTidakTampil() {
        WidgetSnapshot s = snap(3, 2);
        s.showTugas = false;
        List<WidgetComposer.Line> out = WidgetComposer.compose(s, false, 12);
        assertEquals(1 + 3, out.size());
        s.showTugas = true;
        s.showKosakata = false;
        out = WidgetComposer.compose(s, false, 12);
        assertEquals(1 + 2, out.size());
    }

    @Test
    public void artiBisaDisembunyikanDanTugasSelesaiDitandai() {
        WidgetSnapshot s = snap(1, 3);
        s.showMeaning = false;
        List<WidgetComposer.Line> out = WidgetComposer.compose(s, false, 12);
        assertEquals("", out.get(1).c);
        s.tasks.set(0, new WidgetSnapshot.Task("Selesai", 3, 3));
        out = WidgetComposer.compose(s, false, 12);
        boolean found = false;
        for (WidgetComposer.Line l : out) if (l.kind == WidgetComposer.TASK && l.done) found = true;
        assertTrue(found);
    }

    @Test
    public void tanpaTugasMenampilkanCatatan() {
        List<WidgetComposer.Line> out = WidgetComposer.compose(snap(1, 0), false, 12);
        assertEquals(WidgetComposer.NOTE, out.get(out.size() - 1).kind);
    }
}
