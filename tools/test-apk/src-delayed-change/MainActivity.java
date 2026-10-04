package com.example.testapp;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final String INITIAL_LABEL = "before change";
    private static final String CHANGED_LABEL = "after change";
    private static final long CHANGE_DELAY_MS = 5000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        final TextView view = new TextView(this);
        view.setPadding(24, 120, 24, 24);
        view.setText(INITIAL_LABEL);
        setContentView(view);
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            @Override
            public void run() {
                view.setText(CHANGED_LABEL);
            }
        }, CHANGE_DELAY_MS);
    }
}
