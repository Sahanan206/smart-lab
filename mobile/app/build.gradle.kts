plugins {
    alias(libs.plugins.android.application)
}

val smartLabWebUrl = providers.gradleProperty("SMARTLAB_WEB_URL")
    .orElse("https://sahanan206.github.io/smart-lab/")
    .get()

android {
    namespace = "com.sahana.smartlab"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.sahana.smartlab"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "SMARTLAB_WEB_URL", "\"$smartLabWebUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.material)
    implementation(libs.androidx.swiperefreshlayout)
    testImplementation(libs.junit)
}
