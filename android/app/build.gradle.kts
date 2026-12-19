plugins {
    id("com.android.application")
}

android {
    namespace = "com.dnthach.fruitcount"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.dnthach.fruitcount"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // ký bằng khoá debug để tệp APK bản Release cài thẳng được lên điện thoại (gửi thầy cô)
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")

    // Firebase: đăng nhập (Authentication) và dữ liệu (Firestore) — cùng dự án "fruitcount" với bản web
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-firestore")
}

// Giao diện web FruitCount (thư mục ../frontend của dự án) được chép vào assets/www mỗi lần build,
// nên app luôn có đủ mọi trang giống hệt bản web. Mở project ở nơi khác (không có ../frontend)
// thì app dùng bản đã chép sẵn trong src/main/assets/www.
val frontendDir = rootProject.file("../frontend")
val syncWeb = tasks.register<Sync>("syncWeb") {
    description = "Chép giao diện web FruitCount (../frontend) vào assets/www"
    onlyIf { File(frontendDir, "index.html").exists() }
    from(frontendDir) {
        exclude("img/fruits/thu_*/**")
    }
    into(layout.projectDirectory.dir("src/main/assets/www"))
}
tasks.named("preBuild") {
    dependsOn(syncWeb)
}
