-- CIE Phase 4: option-level fee rules, assignment fee stage, statement/refund snapshots.

ALTER TABLE `CieEntryAssignment`
  ADD COLUMN `entryType` ENUM('NORMAL', 'LATE', 'HIGH_LATE') NOT NULL DEFAULT 'NORMAL',
  ADD COLUMN `feeStageId` VARCHAR(191) NULL,
  ADD COLUMN `lockedAt` DATETIME(3) NULL;

CREATE INDEX `CieEntryAssignment_entryType_idx` ON `CieEntryAssignment`(`entryType`);
CREATE INDEX `CieEntryAssignment_feeStageId_idx` ON `CieEntryAssignment`(`feeStageId`);

ALTER TABLE `CieEntryAssignment`
  ADD CONSTRAINT `CieEntryAssignment_feeStageId_fkey`
  FOREIGN KEY (`feeStageId`) REFERENCES `RegistrationFeeStage`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `FeeRule`
  ADD COLUMN `cieSyllabusCode` VARCHAR(191) NULL,
  ADD COLUMN `cieOptionCode` VARCHAR(191) NULL,
  ADD COLUMN `cieSyllabusOptionId` VARCHAR(191) NULL;

CREATE INDEX `FeeRule_cieSyllabusCode_cieOptionCode_idx` ON `FeeRule`(`cieSyllabusCode`, `cieOptionCode`);
CREATE INDEX `FeeRule_cieSyllabusOptionId_idx` ON `FeeRule`(`cieSyllabusOptionId`);

ALTER TABLE `FeeRule`
  ADD CONSTRAINT `FeeRule_cieSyllabusOptionId_fkey`
  FOREIGN KEY (`cieSyllabusOptionId`) REFERENCES `CieSyllabusOption`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `FeeStatementItem`
  ADD COLUMN `cieEntryAssignmentId` VARCHAR(191) NULL,
  ADD COLUMN `cieSyllabusCodeSnapshot` VARCHAR(191) NULL,
  ADD COLUMN `cieOptionCodeSnapshot` VARCHAR(191) NULL,
  ADD COLUMN `cieComponentListSnapshot` TEXT NULL;

CREATE INDEX `FeeStatementItem_cieEntryAssignmentId_idx` ON `FeeStatementItem`(`cieEntryAssignmentId`);

ALTER TABLE `FeeStatementItem`
  ADD CONSTRAINT `FeeStatementItem_cieEntryAssignmentId_fkey`
  FOREIGN KEY (`cieEntryAssignmentId`) REFERENCES `CieEntryAssignment`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `OfflineWithdrawalRefund`
  DROP FOREIGN KEY `OfflineWithdrawalRefund_examSessionId_fkey`;

ALTER TABLE `OfflineWithdrawalRefund`
  MODIFY COLUMN `examSessionId` VARCHAR(191) NULL,
  ADD COLUMN `cieEntryAssignmentId` VARCHAR(191) NULL,
  ADD COLUMN `cieSyllabusCodeSnapshot` VARCHAR(191) NULL,
  ADD COLUMN `cieOptionCodeSnapshot` VARCHAR(191) NULL;

CREATE INDEX `OfflineWithdrawalRefund_cieEntryAssignmentId_idx` ON `OfflineWithdrawalRefund`(`cieEntryAssignmentId`);

ALTER TABLE `OfflineWithdrawalRefund`
  ADD CONSTRAINT `OfflineWithdrawalRefund_examSessionId_fkey`
  FOREIGN KEY (`examSessionId`) REFERENCES `ExamSession`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `OfflineWithdrawalRefund`
  ADD CONSTRAINT `OfflineWithdrawalRefund_cieEntryAssignmentId_fkey`
  FOREIGN KEY (`cieEntryAssignmentId`) REFERENCES `CieEntryAssignment`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
