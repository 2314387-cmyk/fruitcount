package com.dnthach.fruitcount;

import android.content.Intent;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;

import com.dnthach.fruitcount.util.Iso;
import com.dnthach.fruitcount.util.Net;
import com.dnthach.fruitcount.util.Session;
import com.dnthach.fruitcount.util.Ui;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.progressindicator.LinearProgressIndicator;
import com.google.android.material.textfield.TextInputEditText;
import com.google.android.material.textfield.TextInputLayout;
import com.google.firebase.FirebaseNetworkException;
import com.google.firebase.FirebaseTooManyRequestsException;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.auth.UserProfileChangeRequest;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.SetOptions;

import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Đăng nhập / tạo tài khoản bằng Firebase Authentication — cùng tài khoản với bản web.
 * Nhãn đặt phía trên từng ô, lỗi hiện ngay dưới ô bị sai; lỗi chung (mạng, sai mật khẩu) hiện ở khung đỏ.
 */
public class LoginActivity extends AppCompatActivity {
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]{2,}$");

    private boolean registerMode;
    private View nameGroup;
    private TextInputLayout nameLayout, emailLayout, passwordLayout;
    private TextInputEditText nameInput, emailInput, passwordInput;
    private TextView titleText, subText, errorText;
    private MaterialButton submitButton, toggleButton, forgotButton;
    private LinearProgressIndicator progress;
    private final FirebaseAuth auth = FirebaseAuth.getInstance();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        setContentView(R.layout.activity_login);
        Ui.applyInsets(findViewById(R.id.root));

        nameGroup = findViewById(R.id.nameGroup);
        nameLayout = findViewById(R.id.nameLayout);
        emailLayout = findViewById(R.id.emailLayout);
        passwordLayout = findViewById(R.id.passwordLayout);
        nameInput = findViewById(R.id.nameInput);
        emailInput = findViewById(R.id.emailInput);
        passwordInput = findViewById(R.id.passwordInput);
        titleText = findViewById(R.id.titleText);
        subText = findViewById(R.id.subText);
        errorText = findViewById(R.id.errorText);
        submitButton = findViewById(R.id.submitButton);
        toggleButton = findViewById(R.id.toggleButton);
        forgotButton = findViewById(R.id.forgotButton);
        progress = findViewById(R.id.progress);

        submitButton.setOnClickListener(v -> submit());
        toggleButton.setOnClickListener(v -> setMode(!registerMode));
        forgotButton.setOnClickListener(v -> forgot());
        passwordInput.setOnEditorActionListener((v, id, e) -> {
            if (id == EditorInfo.IME_ACTION_DONE) {
                submit();
                return true;
            }
            return false;
        });
        clearOnType(nameInput, nameLayout);
        clearOnType(emailInput, emailLayout);
        clearOnType(passwordInput, passwordLayout);
        setMode(false);
    }

    private void clearOnType(TextInputEditText input, TextInputLayout layout) {
        input.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                if (layout.getError() != null) layout.setError(null);
                errorText.setVisibility(View.GONE);
            }

            @Override
            public void afterTextChanged(Editable s) {
            }
        });
    }

    private void setMode(boolean register) {
        registerMode = register;
        nameGroup.setVisibility(register ? View.VISIBLE : View.GONE);
        titleText.setText(register ? R.string.register_title : R.string.login_title);
        subText.setText(register ? R.string.register_sub : R.string.login_sub);
        submitButton.setText(register ? R.string.do_register : R.string.do_login);
        toggleButton.setText(register ? R.string.to_login : R.string.to_register);
        forgotButton.setVisibility(register ? View.GONE : View.VISIBLE);
        passwordLayout.setHelperText(register ? getString(R.string.password_rule) : null);
        if (android.os.Build.VERSION.SDK_INT >= 26) passwordInput.setAutofillHints(register ? "newPassword" : "password");
        nameLayout.setError(null);
        emailLayout.setError(null);
        passwordLayout.setError(null);
        errorText.setVisibility(View.GONE);
    }

    private String text(TextInputEditText e) {
        return e.getText() == null ? "" : e.getText().toString().trim();
    }

    /** Kiểm tra từng ô; ô sai hiện lỗi ngay bên dưới và được chọn để sửa. */
    private boolean validate(String name, String email, String pass) {
        View first = null;
        if (registerMode && name.isEmpty()) {
            nameLayout.setError("Nhập họ và tên.");
            first = nameInput;
        }
        if (email.isEmpty()) {
            emailLayout.setError("Nhập email.");
            if (first == null) first = emailInput;
        } else if (!EMAIL.matcher(email).matches()) {
            emailLayout.setError("Email chưa đúng dạng, ví dụ ten@gmail.com.");
            if (first == null) first = emailInput;
        }
        if (pass.isEmpty()) {
            passwordLayout.setError("Nhập mật khẩu.");
            if (first == null) first = passwordInput;
        } else if (registerMode && (pass.length() < 8 || !pass.matches(".*[A-Za-zÀ-ỹ].*") || !pass.matches(".*\\d.*"))) {
            passwordLayout.setError(getString(R.string.password_rule));   // giống quy tắc của bản web
            if (first == null) first = passwordInput;
        }
        if (first != null) {
            first.requestFocus();
            return false;
        }
        return true;
    }

    private void submit() {
        String email = text(emailInput).toLowerCase();
        String pass = passwordInput.getText() == null ? "" : passwordInput.getText().toString();
        String name = text(nameInput);
        errorText.setVisibility(View.GONE);
        if (!validate(name, email, pass)) return;
        if (!Net.isOnline(this)) {
            showError("Đang không có mạng. Lần đăng nhập đầu cần Internet; sau đó app đếm quả được cả khi offline.");
            return;
        }
        setBusy(true);
        if (registerMode) {
            auth.createUserWithEmailAndPassword(email, pass)
                    .addOnSuccessListener(r -> {
                        FirebaseUser u = r.getUser();
                        if (u == null) {
                            done(email, pass);
                            return;
                        }
                        u.updateProfile(new UserProfileChangeRequest.Builder().setDisplayName(name).build());
                        // hồ sơ người dùng giống bản web: users/{uid}
                        Map<String, Object> profile = new HashMap<>();
                        profile.put("name", name);
                        profile.put("role", "owner");
                        profile.put("org", "");
                        profile.put("phone", "");
                        profile.put("createdAt", Iso.now());
                        FirebaseFirestore.getInstance().collection("users").document(u.getUid())
                                .set(profile, SetOptions.merge())
                                .addOnCompleteListener(t -> done(email, pass));
                    })
                    .addOnFailureListener(this::fail);
        } else {
            auth.signInWithEmailAndPassword(email, pass)
                    .addOnSuccessListener(r -> done(email, pass))
                    .addOnFailureListener(this::fail);
        }
    }

    private void fail(Exception e) {
        setBusy(false);
        String code = e instanceof FirebaseAuthException ? ((FirebaseAuthException) e).getErrorCode() : "";
        String msg = message(e);
        if ("ERROR_INVALID_EMAIL".equals(code) || "ERROR_EMAIL_ALREADY_IN_USE".equals(code)) {
            emailLayout.setError(msg);
            emailInput.requestFocus();
        } else if ("ERROR_WEAK_PASSWORD".equals(code)) {
            passwordLayout.setError(msg);
            passwordInput.requestFocus();
        } else {
            showError(msg);
        }
    }

    private void done(String email, String pass) {
        Session.rememberForWeb(email, pass); // để phần web tự đăng nhập lần đầu mở
        startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        finish();
    }

    private void forgot() {
        String email = text(emailInput).toLowerCase();
        if (!EMAIL.matcher(email).matches()) {
            emailLayout.setError("Nhập email của tài khoản để nhận thư đặt lại mật khẩu.");
            emailInput.requestFocus();
            return;
        }
        setBusy(true);
        auth.sendPasswordResetEmail(email)
                .addOnSuccessListener(r -> {
                    setBusy(false);
                    errorText.setVisibility(View.GONE);
                    Toast.makeText(this, "Đã gửi thư đặt lại mật khẩu tới " + email, Toast.LENGTH_LONG).show();
                })
                .addOnFailureListener(this::fail);
    }

    private void setBusy(boolean busy) {
        progress.setVisibility(busy ? View.VISIBLE : View.GONE);
        submitButton.setEnabled(!busy);
        toggleButton.setEnabled(!busy);
        forgotButton.setEnabled(!busy);
        nameInput.setEnabled(!busy);
        emailInput.setEnabled(!busy);
        passwordInput.setEnabled(!busy);
    }

    private void showError(String msg) {
        errorText.setText(msg);
        errorText.setVisibility(View.VISIBLE);
    }

    /** Lỗi Firebase → câu tiếng Việt dễ hiểu. */
    static String message(Exception e) {
        if (e instanceof FirebaseNetworkException) return "Không kết nối được Firebase. Kiểm tra Internet rồi thử lại.";
        if (e instanceof FirebaseTooManyRequestsException) return "Thử quá nhiều lần. Đợi một lúc rồi thử lại.";
        if (e instanceof FirebaseAuthException) {
            switch (((FirebaseAuthException) e).getErrorCode()) {
                case "ERROR_INVALID_EMAIL": return "Email không hợp lệ.";
                case "ERROR_WRONG_PASSWORD":
                case "ERROR_USER_NOT_FOUND":
                case "ERROR_INVALID_CREDENTIAL": return "Email hoặc mật khẩu không đúng.";
                case "ERROR_USER_DISABLED": return "Tài khoản đã bị khoá.";
                case "ERROR_EMAIL_ALREADY_IN_USE": return "Email này đã có tài khoản. Hãy đăng nhập.";
                case "ERROR_WEAK_PASSWORD": return "Mật khẩu quá yếu.";
                case "ERROR_OPERATION_NOT_ALLOWED": return "Dự án Firebase chưa bật đăng nhập bằng email.";
                default: break;
            }
        }
        return e.getMessage() == null ? "Có lỗi, thử lại." : e.getMessage();
    }
}
