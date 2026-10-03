package com.example.testapp;

import android.app.Activity;
import android.os.Bundle;
import android.view.WindowManager;
import android.widget.EditText;

public class MainActivity extends Activity {
    private static final String SELFTEST_TEXT =
        "abcdefghijklmnopqrstuvwxyz ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789 "
        + "@ . - _ + = , : / ~ user@example.com %s é ' \" \\ $ ` ; & | ( ) < > * ? # !\nend";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        EditText field = new EditText(this);
        field.setSingleLine(false);
        field.setHint("");
        if (getIntent().getBooleanExtra("selftest", false)) {
            field.setText(SELFTEST_TEXT);
        }
        setContentView(field);
        field.requestFocus();
    }
}
