package com.ahmedmadni.memoflow;
import org.junit.Test;
import com.google.mlkit.vision.digitalink.recognition.RecognitionContext;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

public class HandwritingInputTest {
    @Test public void acceptsLegacyAndTimedInkWithoutInventingTimes() {
        double[][][] points = {{{0, 0}, {1000, 1000}}};
        HandwritingInput.validate(points, null, 1.4, 60);
        HandwritingInput.validate(points, new long[][]{{100, 101}}, .7, 40);
        HandwritingInput.validate(points, new long[][]{null}, 1, 40);
    }
    @Test public void validatesPreContextByUnicodeCodePointAndRejectsControls() {
        HandwritingInput.validatePreContext(null);
        HandwritingInput.validatePreContext("");
        HandwritingInput.validatePreContext("ع".repeat(20));
        HandwritingInput.validatePreContext("😀".repeat(20));
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.validatePreContext("ع".repeat(21)));
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.validatePreContext("نص\nجديد"));
    }
    @Test public void buildsRecognitionContextWithExactArabicPreContextAndSpaces() {
        RecognitionContext context = HandwritingInput.recognitionContext("الربح السابق ", 300f, 42f);
        assertEquals("الربح السابق ", context.getPreContext());
        assertEquals(300f, context.getWritingArea().getWidth(), .001f);
        assertEquals(42f, context.getWritingArea().getHeight(), .001f);
    }
    @Test public void omitsEmptyPreContextAndRejectsInvalidWritingArea() {
        assertNull(HandwritingInput.recognitionContext("", 100f, 40f).getPreContext());
        assertNull(HandwritingInput.recognitionContext(null, 100f, 40f).getPreContext());
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.recognitionContext("نص", Float.NaN, 40f));
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.recognitionContext("نص", 100f, 0f));
    }
    @Test public void refusesCorruptCoordinatesAndTiming() {
        double[][][] points = {{{1, 2}, {3, 4}}};
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.validate(points, new long[][]{{2}}, 1, 40));
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.validate(points, new long[][]{{2, 1}}, 1, 40));
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.validate(new double[][][]{{{Double.NaN, 0}}}, null, 1, 40));
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.validate(new double[][][]{{{1001, 0}}}, null, 1, 40));
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.validate(new double[0][][], null, 1, 40));
        assertThrows(IllegalArgumentException.class, () -> HandwritingInput.validate(points, null, 0, 40));
    }
}
