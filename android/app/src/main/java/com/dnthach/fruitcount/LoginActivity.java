package com.dnthach.fruitcount;

import android.content.Intent;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;

import com.dnthach.fruitcount.util.Iso;
import com.dnthach.fruitcount.util.Session;
import com.dnthach.fruitcount.util.Ui;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.progressindicator.LinearProgressIndicator;
import com.google.android.material.textfield.TextInputEditText;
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

/** Đăng nhập / tạo tài khoản bằng Firebase Authentication — cùng tài khoản với bản web. */
public class LoginActivity extends AppCompatActivity {
    private boolean registerMode;
    private View nameLayout;
    private TextInputEditText nameInput, emailInput, passwordInput;
    private TextView titleText, errorText;
    private MaterialButton submitButton, toggleButton, forgotButton;
    private LinearProgressIndicator progress;
    private final FirebaseAuth auth = FirebaseAuth.getInstance();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        setContentView(R.layout.activity_login);
        Ui.applyInsets(findViewById(R.id.root));

        nameLayout = findViewById(R.id.nameLayout);
        nameInput = findViewById(R.id.nameInput);
        emailInput = findViewById(R.id.emailInput);
        passwordInput = findViewById(R.id.passwordInput);
        titleText = findViewById(R.id.titleText);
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
    }

    private void setMode(boolean register) {
        registerMode = register;
        nameLayout.setVisibility(register ? View.VISIBLE : View.GONE);
        titleText.setText(register ? R.string.register_title : R.string.login_title);
        submitButton.setText(register ? R.string.do_register : R.string.do_login);
        toggleButton.setText(register ? R.string.to_login : R.string.to_register);
        forgotButton.setVisibility(register ? View.GONE : View.VISIBLE);
        errorText.setVisibility(View.GONE);
    }

    private String text(TextInputEditText e) {
        return e.getText() == null ? "" : e.getText().toString().trim();
    }

    private void submit() {
        String email = text(emailInput).toLowerCase();
        String pass = passwordInput.getText() == null ? "" : passwordInput.getText().toString();
        String name = text(nameInput);
        if (TextUtils.isEmpty(email) || !email.contains("@")) {
            showError("Nhập email hợp lệ.");
            return;
        }
        if (registerMode) {
            if (name.isEmpty()) {
                showError("Nhập họ và tên.");
                return;
            }
            // giống quy tắc của bản web
            if (pass.length() < 8) {
                showError("Mật khẩu cần ít nhất 8 ký tự.");
                return;
            }
            if (!pass.matches(".*[A-Za-zÀ-ỹ].*") || !pass.matches(".*\\d.*")) {
                showError("Mật khẩu cần có cả chữ và số.");
                return;
            }
        } else if (pass.isEmpty()) {
            showError("Nhập mật khẩu.");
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
                    .addOnFailureListener(e -> {
                        setBusy(false);
                        showError(message(e));
                    });
        } else {
            auth.signInWithEmailAndPassword(email, pass)
                    .addOnSuccessListener(r -> done(email, pass))
                    .addOnFailureListener(e -> {
                        setBusy(false);
                        showError(message(e));
                    });
        }
    }

    private void done(String email, String pass) {
        Session.rememberForWeb(email, pass); // để phần web tự đăng nhập lần đầu mở
        startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        finish();
    }

    private void forgot() {
        String email = text(emailInput).toLowerCase();
        if (!email.contains("@")) {
            showError("Nhập email ở ô trên rồi bấm lại “Quên mật khẩu?”.");
            return;
        }
        setBusy(true);
        auth.sendPasswordResetEmail(email)
                .addOnSuccessListener(r -> {
                    setBusy(false);
                    errorText.setVisibility(View.GONE);
                    Toast.makeText(this, "Đã gửi thư đặt lại mật khẩu tới " + email, Toast.LENGTH_LONG).show();
                })
                .addOnFailureListener(e -> {
                    setBusy(false);
                    showError(message(e));
                });
    }

    private void setBusy(boolean busy) {
        progress.setVisibility(busy ? View.VISIBLE : View.GONE);
        submitButton.setEnabled(!busy);
        toggleButton.setEnabled(!busy);
        forgotButton.setEnabled(!busy);
    }

    private void showError(String msg) {
        errorText.setText(msg);
        errorText.setVisibility(View.VISIBLE);
    }

    /** Lỗi Firebase → câu tiếng Việt dễ hiểu. */
    static String message(Exception e) {
        if (e instanceof FirebaseNetworkException) return "Không có mạng. Kiểm tra kết nối Internet rồi thử lại.";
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
