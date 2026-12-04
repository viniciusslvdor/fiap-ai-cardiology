# Chest X-ray classification with CNNs

Notebook: [`notebooks/cxr_cnn_classification.ipynb`](../../notebooks/cxr_cnn_classification.ipynb) (PyTorch, runs on
Google Colab with GPU) · Figures and metrics: [`results/vision/`](../../results/vision/)

## Task and data

The task is to classify a chest X-ray as **cardiomegaly** or **no finding**, using the patient-level splits from the
preprocessing notebook: 4,822 training, 1,148 validation and 970 test images. Training and inference ran on an
NVIDIA RTX 4070 with mixed precision.

## Models

| Model | Input | Trained weights | Description |
|---|---|---|---|
| CNN from scratch | 1 × 224 × 224, dataset normalization | 2,353,569 (all) | 5 blocks of two 3×3 convolutions + batch normalization + ReLU + max pooling (32→256 channels), global average pooling, dropout 0.3, 1 output |
| ResNet50 frozen | 3 × 224 × 224, ImageNet normalization | 2,049 (last layer only) | ImageNet weights as a fixed feature extractor (*feature extraction*) |
| ResNet50 fine-tuned | 3 × 224 × 224, ImageNet normalization | 23,510,081 (all) | Starts from ImageNet; learning rate 1e-4 for the pretrained layers and 1e-3 for the new layer |

All three models use:

- binary cross-entropy weighted by the class ratio (1.48);
- AdamW with a cosine learning-rate schedule;
- early stopping on the validation ROC-AUC;
- the same data augmentation without horizontal flip.

The decision threshold of each model is chosen **on the validation set**, at the point that maximizes sensitivity +
specificity (Youden). It is then applied unchanged to the test set.

**Fine-tuning settings.** The first attempt trained only the last two ResNet50 stages with weak regularization. It
memorized the training set in a few epochs and stopped at 0.897 validation ROC-AUC. Other settings were then
compared on the validation set:

| Setting | Best validation ROC-AUC |
|---|---|
| Last two stages, lr 1e-4, weight decay 1e-4 (first attempt) | 0.897 |
| Whole network, lr 3e-5 | 0.893 |
| Last two stages, lr 3e-5 | 0.895 |
| Whole network, lr 1e-5, stronger augmentation, label smoothing | 0.890 |
| ResNet18, whole network, lr 1e-4 | 0.909 |
| Whole network, lr 5e-5, stronger augmentation, weight decay 0.05, dropout 0.5 | 0.912 |
| **Whole network, lr 1e-4, stronger augmentation, weight decay 0.05, dropout 0.5** | **0.917** |

The chosen setting adds three things against overfitting:

- stronger augmentation (±10°, zoom 0.85–1.15, shift ±8%);
- dropout 0.5 and weight decay 0.05;
- 2 warm-up epochs.

The test set was not used for any of these choices.

## Results on the test set (970 images, 355 with cardiomegaly)

| Model | Threshold | Accuracy | Precision | Recall (sensitivity) | Specificity | F1 | ROC-AUC |
|---|---|---|---|---|---|---|---|
| CNN from scratch | 0.279 | 0.825 | 0.724 | 0.842 | 0.815 | 0.779 | 0.915 |
| ResNet50 frozen | 0.440 | 0.684 | 0.550 | 0.749 | 0.646 | 0.634 | 0.767 |
| **ResNet50 fine-tuned** | 0.501 | **0.835** | **0.735** | **0.859** | **0.821** | **0.792** | **0.915** |

| Confusion matrix (rows = truth) | CNN from scratch | ResNet50 frozen | ResNet50 fine-tuned |
|---|---|---|---|
| No finding → predicted no finding / cardiomegaly | 501 / 114 | 397 / 218 | 505 / 110 |
| Cardiomegaly → predicted no finding / cardiomegaly | 56 / 299 | 89 / 266 | 50 / 305 |

![Confusion matrices and ROC curves](../../results/vision/confusion_roc.png)

![Training curves](../../results/vision/training_curves.png)

## Analysis

- **Feature extraction alone is not enough.** The frozen ResNet50 reached only 0.767 ROC-AUC. ImageNet features (cats, cars, textures) do not describe the size of the heart in a grayscale X-ray, and only the last layer could adapt.
- **Fine-tuning gives the best model.** It has the highest accuracy, recall and F1, and the fewest missed cases (50 false negatives against 56 for the CNN from scratch).
- **Fine-tuning learns fastest, then overfits.** Its best epoch is the 5th, after which the training loss falls to 0.08 while the validation loss rises. Regularization and early stopping were decisive.
- **The CNN from scratch reaches the same ROC-AUC (0.915) with 10 times fewer weights.** It needed more epochs (best at epoch 23) and its validation loss oscillates. Cardiomegaly is a global finding, the width of the heart relative to the chest, which a small network can learn from a few thousand images. For a more subtle finding, the advantage of transfer learning would likely be larger.
- **Speed.** Both models classify an image in under 1 ms on the GPU, in batches. The saved weights take 4.7 MB (CNN) and 47.2 MB (ResNet50, half precision).

**Grad-CAM** highlights the regions that increased the cardiomegaly score. In the correct positives the map covers
the cardiac silhouette. In the errors, the attention moves to the mediastinum or the abdomen.

![Grad-CAM examples](../../results/vision/gradcam_examples.png)

## Limitations

- **Labels.** They were extracted from the reports by text mining and contain errors. The test set has the same noise.
- **Single hospital.** All images come from the NIH Clinical Center. Performance on other equipment or populations is unknown.
- **Easier than real screening.** The negatives are only *no finding* images, and the subset has 40% cardiomegaly against 2.5% in practice.
- **Single run.** The results come from one seed and one split, so differences under about 0.01 are within the noise.
- Performance by sex, age and view position is analysed in [fairness.md](fairness.md).
