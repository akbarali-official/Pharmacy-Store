-- CreateTable
CREATE TABLE "PrescriptionLog" (
    "id" SERIAL NOT NULL,
    "branchId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "invoiceNo" TEXT,
    "patientName" TEXT NOT NULL,
    "patientAge" TEXT,
    "patientPhone" TEXT,
    "prescriberName" TEXT NOT NULL,
    "prescriberRegNo" TEXT,
    "prescriberClinic" TEXT,
    "prescriptionDate" DATE NOT NULL,
    "items" JSONB NOT NULL,
    "notes" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrescriptionLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PrescriptionLog_branchId_createdAt_idx" ON "PrescriptionLog"("branchId", "createdAt");

-- CreateIndex
CREATE INDEX "PrescriptionLog_patientName_idx" ON "PrescriptionLog"("patientName");
