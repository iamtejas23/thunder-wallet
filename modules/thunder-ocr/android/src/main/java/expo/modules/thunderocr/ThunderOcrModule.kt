package expo.modules.thunderocr

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// On-device OCR for Smart Expense Capture.
// The image is read from a local file:// or content:// URI and recognised on
// the device by ML Kit's bundled model. Nothing is uploaded or stored; the
// recognised text is returned to JS only.
class ThunderOcrModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ThunderOcr")

    AsyncFunction("recognizeTextAsync") { uri: String, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject(ERR_OCR_FAILED, "App context is not available", null)
        return@AsyncFunction
      }

      val image = try {
        InputImage.fromFilePath(context, Uri.parse(uri))
      } catch (e: SecurityException) {
        // A shared content:// URI whose temporary read grant has ended (or was never given).
        promise.reject(ERR_ACCESS_DENIED, "The shared image can no longer be opened", e)
        return@AsyncFunction
      } catch (e: Throwable) {
        // Unreadable, unsupported or too large to decode.
        promise.reject(ERR_OCR_FAILED, "Could not open the image", e)
        return@AsyncFunction
      }

      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      recognizer.process(image)
        .addOnSuccessListener { result ->
          val lines = ArrayList<Map<String, Any>>()
          for (block in result.textBlocks) {
            for (line in block.lines) {
              val entry = HashMap<String, Any>()
              entry["text"] = line.text
              line.boundingBox?.let { box ->
                entry["top"] = box.top
                entry["left"] = box.left
                entry["bottom"] = box.bottom
                entry["right"] = box.right
              }
              lines.add(entry)
            }
          }
          promise.resolve(mapOf("text" to result.text, "lines" to lines))
        }
        .addOnFailureListener { e ->
          promise.reject(ERR_OCR_FAILED, e.message ?: "Text recognition failed", e)
        }
        .addOnCompleteListener { recognizer.close() }
    }
  }

  companion object {
    private const val ERR_OCR_FAILED = "ERR_OCR_FAILED"
    private const val ERR_ACCESS_DENIED = "ERR_ACCESS_DENIED"
  }
}
