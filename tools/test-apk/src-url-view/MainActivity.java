package com.example.testapp;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final String NO_URL = "NO_URL_RECEIVED";

    private TextView view;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        view = new TextView(this);
        view.setTextIsSelectable(false);
        view.setPadding(24, 120, 24, 24);
        setContentView(view);
        show(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        show(intent);
    }

    private void show(Intent intent) {
        String data = intent.getDataString();
        view.setText(data == null ? NO_URL : data);
    }
}
