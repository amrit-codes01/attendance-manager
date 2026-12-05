import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { AttendanceSession, Student, Subject } from '../types';
import {
  compareRollNo,
  computeSessionStats,
  formatPercent,
  formatReadableDate,
  getStudentHistory,
  getStudentSubjectBreakdown,
  getTodayISO,
} from './attendanceUtils';

function sanitizeFileSegment(text: string): string {
  const cleaned = text.replace(/[^a-zA-Z0-9]+/g, '');
  return cleaned || 'Report';
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  const base = name.replace(/[:\\/?*[\]]/g, '').trim().slice(0, 28) || 'Sheet';
  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate)) {
    const suffix = `_${counter}`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter++;
  }
  usedNames.add(candidate);
  return candidate;
}

/**
 * Generates a PDF attendance report for a selected day (single subject or all subjects of that day).
 */
export function exportDayToPDF(params: {
  date: string;
  sessions: AttendanceSession[];
  students: Student[];
  subjects: Subject[];
  subjectIdFilter: string; // 'all' or specific subjectId
  onlyPresent?: boolean;
}): string {
  const { date, sessions, students, subjects, subjectIdFilter, onlyPresent = false } = params;
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const sortedStudents = [...students].sort((a, b) => compareRollNo(a.rollNo, b.rollNo));

  const targetSessions =
    subjectIdFilter === 'all'
      ? sessions.filter((s) => s.date === date)
      : sessions.filter((s) => s.date === date && s.subjectId === subjectIdFilter);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  targetSessions.forEach((sess, index) => {
    if (index > 0) {
      doc.addPage();
    }

    const subj = subjectMap.get(sess.subjectId);
    const subjName = subj?.name || 'Unknown Subject';
    const teacherName = subj?.teacher ? ` | Faculty: ${subj.teacher}` : '';
    const stats = computeSessionStats(sess, sortedStudents);

    // Header
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(
      onlyPresent ? 'CS&IT Present Students Report 2026' : 'CS&IT Attendance Report 2026',
      14,
      18
    );

    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Date: ${formatReadableDate(date)} (${date})`, 14, 25);
    doc.text(`Subject: ${subjName}${teacherName}`, 14, 31);

    // Summary line
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(14, 35, 182, 11, 2, 2, 'F');
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(
      onlyPresent
        ? `Present Students: ${stats.present}    |    Class Strength: ${stats.totalStudents}    |    Attendance: ${formatPercent(stats.percentage)}`
        : `Total Students: ${stats.totalStudents}    |    Present: ${stats.present}    |    Absent: ${stats.absent}    |    Attendance: ${formatPercent(stats.percentage)}`,
      18,
      42
    );

    if (onlyPresent) {
      const presentStudents = sortedStudents.filter((st) => sess.records[st.rollNo] === 'present');
      const tableBody =
        presentStudents.length > 0
          ? presentStudents.map((st, idx) => [String(idx + 1), st.rollNo, st.name, 'Present'])
          : [['—', '—', 'No students marked present', '—']];

      autoTable(doc, {
        startY: 50,
        head: [['S.No', 'Roll No', 'Student Name', 'Status']],
        body: tableBody,
        theme: 'grid',
        styles: {
          fontSize: 8.5,
          cellPadding: 2.2,
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: [22, 101, 52],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        columnStyles: {
          0: { cellWidth: 16, halign: 'center' },
          1: { cellWidth: 28, fontStyle: 'bold' },
          2: { cellWidth: 'auto' },
          3: { cellWidth: 28, halign: 'center' },
        },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 3 && String(data.cell.raw) === 'Present') {
            data.cell.styles.textColor = [5, 150, 105];
            data.cell.styles.fontStyle = 'bold';
          }
        },
        didDrawPage: (data) => {
          const pageHeight = doc.internal.pageSize.getHeight();
          doc.setFontSize(8);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(148, 163, 184);
          doc.text('CS&IT 2026 · Created by AMRIT DUBEY', 14, pageHeight - 8);
          doc.text(`Page ${data.pageNumber}`, 196, pageHeight - 8, { align: 'right' });
        },
      });
    } else {
      const tableBody = sortedStudents.map((st) => {
        const raw = sess.records[st.rollNo];
        const statusLabel = raw === 'present' ? 'Present' : raw === 'absent' ? 'Absent' : 'Not Marked';
        return [st.rollNo, st.name, statusLabel];
      });

      autoTable(doc, {
        startY: 50,
        head: [['Roll No', 'Student Name', 'Status']],
        body: tableBody,
        theme: 'grid',
        styles: {
          fontSize: 8.5,
          cellPadding: 2.2,
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: [30, 41, 59],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        columnStyles: {
          0: { cellWidth: 28, fontStyle: 'bold' },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 32, halign: 'center' },
        },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 2) {
            const val = String(data.cell.raw);
            if (val === 'Present') {
              data.cell.styles.textColor = [5, 150, 105];
              data.cell.styles.fontStyle = 'bold';
            } else if (val === 'Absent') {
              data.cell.styles.textColor = [220, 38, 38];
              data.cell.styles.fontStyle = 'bold';
            } else {
              data.cell.styles.textColor = [100, 116, 139];
            }
          }
        },
        didDrawPage: (data) => {
          const pageHeight = doc.internal.pageSize.getHeight();
          doc.setFontSize(8);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(148, 163, 184);
          doc.text('CS&IT 2026 · Created by AMRIT DUBEY', 14, pageHeight - 8);
          doc.text(`Page ${data.pageNumber}`, 196, pageHeight - 8, { align: 'right' });
        },
      });
    }
  });

  let fileSubjectLabel = 'AllSubjects';
  if (subjectIdFilter !== 'all') {
    const subj = subjectMap.get(subjectIdFilter);
    fileSubjectLabel = sanitizeFileSegment(subj?.name || 'Subject');
  }
  const prefix = onlyPresent ? 'Present_Students' : 'Attendance';
  const filename = `${prefix}_${date}_${fileSubjectLabel}.pdf`;
  doc.save(filename);
  return filename;
}

/**
 * Option A Excel Export: A particular day's attendance (selected subject or all subjects of that day).
 */
export function exportDayToExcel(params: {
  date: string;
  sessions: AttendanceSession[];
  students: Student[];
  subjects: Subject[];
  subjectIdFilter: string;
}): string {
  const { date, sessions, students, subjects, subjectIdFilter } = params;
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const sortedStudents = [...students].sort((a, b) => compareRollNo(a.rollNo, b.rollNo));

  const targetSessions =
    subjectIdFilter === 'all'
      ? sessions.filter((s) => s.date === date)
      : sessions.filter((s) => s.date === date && s.subjectId === subjectIdFilter);

  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();

  targetSessions.forEach((sess) => {
    const subj = subjectMap.get(sess.subjectId);
    const subjName = subj?.name || 'Unknown Subject';
    const stats = computeSessionStats(sess, sortedStudents);

    const rows: Array<Array<string | number>> = [
      ['CS&IT Attendance Report 2026'],
      ['Date', date, 'Subject', subjName],
      ['Total Students', stats.totalStudents, 'Present', stats.present, 'Absent', stats.absent, 'Percentage', formatPercent(stats.percentage)],
      [],
      ['Roll No', 'Student Name', 'Status'],
    ];

    sortedStudents.forEach((st) => {
      const raw = sess.records[st.rollNo];
      const statusLabel = raw === 'present' ? 'Present' : raw === 'absent' ? 'Absent' : 'Not Marked';
      rows.push([st.rollNo, st.name, statusLabel]);
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 14 }, { wch: 30 }, { wch: 14 }];
    const sheetName = sanitizeSheetName(subjName, usedSheetNames);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  });

  let fileSubjectLabel = 'AllSubjects';
  if (subjectIdFilter !== 'all') {
    const subj = subjectMap.get(subjectIdFilter);
    fileSubjectLabel = sanitizeFileSegment(subj?.name || 'Subject');
  }
  const filename = `Attendance_${date}_${fileSubjectLabel}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Option B Excel Export: Full report with one sheet per subject
 * (students as rows, dates as columns with P/A, plus Attended, Total Classes, Total %).
 */
export function exportFullReportToExcel(params: {
  students: Student[];
  subjects: Subject[];
  sessions: AttendanceSession[];
  startDate?: string;
  endDate?: string;
}): string {
  const { students, subjects, sessions, startDate = '', endDate = '' } = params;
  const sortedStudents = [...students].sort((a, b) => compareRollNo(a.rollNo, b.rollNo));
  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();

  const filteredSessions = sessions.filter((sess) => {
    if (startDate && sess.date < startDate) return false;
    if (endDate && sess.date > endDate) return false;
    return true;
  });

  // First sheet: Overall summary across all subjects
  const overviewHeaders = [
    'Roll No',
    'Student Name',
    'Total Classes',
    'Attended',
    'Absent',
    'Attendance %',
    'Status',
  ];
  const overviewRows: Array<Array<string | number>> = [
    ['CS&IT 2026 — Overall Attendance Summary'],
    ['Generated On', getTodayISO(), 'Date Range', startDate || endDate ? `${startDate || 'Start'} to ${endDate || 'Present'}` : 'All Dates'],
    [],
    overviewHeaders,
  ];

  sortedStudents.forEach((st) => {
    let attended = 0;
    let absent = 0;
    for (const sess of filteredSessions) {
      const r = sess.records[st.rollNo];
      if (r === 'present') attended++;
      else if (r === 'absent') absent++;
    }
    const total = attended + absent;
    const pct = total > 0 ? Math.round((attended / total) * 1000) / 10 : null;
    overviewRows.push([
      st.rollNo,
      st.name,
      total,
      attended,
      absent,
      pct === null ? 'N/A' : `${pct}%`,
      pct !== null && pct < 75 ? 'Below 75%' : 'OK',
    ]);
  });

  const overviewSheet = XLSX.utils.aoa_to_sheet(overviewRows);
  overviewSheet['!cols'] = [
    { wch: 12 },
    { wch: 28 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, overviewSheet, sanitizeSheetName('Overall Summary', usedSheetNames));

  // One sheet per subject
  subjects.forEach((subj) => {
    const subjSessions = filteredSessions
      .filter((s) => s.subjectId === subj.id)
      .sort((a, b) => a.date.localeCompare(b.date));

    const dateCols = subjSessions.map((s) => s.date);
    const headerRow = ['Roll No', 'Student Name', ...dateCols, 'Attended', 'Total Classes', 'Total %'];

    const sheetRows: Array<Array<string | number>> = [
      [`Subject: ${subj.name}${subj.teacher ? ` (${subj.teacher})` : ''}`],
      [],
      headerRow,
    ];

    sortedStudents.forEach((st) => {
      let attended = 0;
      let total = 0;
      const dateMarks = subjSessions.map((sess) => {
        const mark = sess.records[st.rollNo];
        if (mark === 'present') {
          attended++;
          total++;
          return 'P';
        }
        if (mark === 'absent') {
          total++;
          return 'A';
        }
        return '-';
      });
      const pct = total > 0 ? `${Math.round((attended / total) * 1000) / 10}%` : 'N/A';
      sheetRows.push([st.rollNo, st.name, ...dateMarks, attended, total, pct]);
    });

    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    ws['!cols'] = [
      { wch: 12 },
      { wch: 28 },
      ...dateCols.map(() => ({ wch: 12 })),
      { wch: 11 },
      { wch: 13 },
      { wch: 11 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(subj.name, usedSheetNames));
  });

  const filename = `CSIT_2026_Full_Attendance_${getTodayISO()}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Generates an individual student PDF report containing overall summary,
 * subject-wise breakdown, and every individual class date/status log.
 */
export function exportStudentToPDF(params: {
  student: Student;
  subjects: Subject[];
  sessions: AttendanceSession[];
  subjectIdFilter?: string;
  startDate?: string;
  endDate?: string;
  statusFilter?: 'all' | 'present' | 'absent';
}): string {
  const {
    student,
    subjects,
    sessions,
    subjectIdFilter = 'all',
    startDate = '',
    endDate = '',
    statusFilter = 'all',
  } = params;

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const rawBreakdown = getStudentSubjectBreakdown(student.rollNo, subjects, sessions, {
    startDate,
    endDate,
  });
  const breakdown =
    subjectIdFilter !== 'all'
      ? rawBreakdown.filter((row) => row.subject.id === subjectIdFilter)
      : rawBreakdown;

  const allHistory = getStudentHistory(student.rollNo, sessions, subjects, {
    subjectId: subjectIdFilter,
    startDate,
    endDate,
  }).sort((a, b) => a.date.localeCompare(b.date));

  const filteredHistory =
    statusFilter === 'all'
      ? allHistory
      : allHistory.filter((entry) => entry.status === statusFilter);

  const attended = allHistory.filter((e) => e.status === 'present').length;
  const absent = allHistory.filter((e) => e.status === 'absent').length;
  const totalClasses = attended + absent;
  const percentage = totalClasses > 0 ? Math.round((attended / totalClasses) * 1000) / 10 : null;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Header
  doc.setFontSize(15.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('CS&IT Individual Student Attendance Report 2026', 14, 18);

  const subjectLabel =
    subjectIdFilter !== 'all'
      ? subjectMap.get(subjectIdFilter)?.name || 'Selected Subject'
      : 'All Subjects';
  const periodLabel =
    startDate || endDate
      ? `${startDate || 'Start'} to ${endDate || 'Present'}`
      : 'All Recorded Dates';

  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text(`Student: ${student.rollNo} — ${student.name}`, 14, 25);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Subject: ${subjectLabel}    |    Period: ${periodLabel}`, 14, 31);

  // Summary bar
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14, 35, 182, 11, 2, 2, 'F');
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Total Classes: ${totalClasses}    |    Attended: ${attended}    |    Absent: ${absent}    |    Overall: ${formatPercent(percentage)}`,
    18,
    42
  );

  // Section 1: Subject-wise Breakdown
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Subject-wise Attendance Summary', 14, 54);

  const breakdownBody =
    breakdown.length > 0
      ? breakdown.map((row) => [
          row.subject.name,
          row.subject.teacher || '—',
          String(row.attended),
          String(row.absent),
          String(row.totalClasses),
          formatPercent(row.percentage),
        ])
      : [['No subjects configured', '—', '0', '0', '0', '—']];

  const drawFooter = (pageNumber: number) => {
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(148, 163, 184);
    doc.text('CS&IT 2026 · Created by AMRIT DUBEY', 14, pageHeight - 8);
    doc.text(`Page ${pageNumber}`, 196, pageHeight - 8, { align: 'right' });
  };

  autoTable(doc, {
    startY: 57,
    head: [['Subject', 'Faculty', 'Attended', 'Absent', 'Total', '%']],
    body: breakdownBody,
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 'auto', fontStyle: 'bold' },
      1: { cellWidth: 42 },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 18, halign: 'center' },
      4: { cellWidth: 18, halign: 'center' },
      5: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 5) {
        const raw = String(data.cell.raw);
        const num = parseFloat(raw);
        if (!Number.isNaN(num)) {
          if (num >= 75) data.cell.styles.textColor = [5, 150, 105];
          else if (num >= 60) data.cell.styles.textColor = [217, 119, 6];
          else data.cell.styles.textColor = [220, 38, 38];
        }
      }
    },
    didDrawPage: (data) => drawFooter(data.pageNumber),
  });

  // Section 2: Individual Classes Date-by-Date Log
  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  let nextY = (docWithTable.lastAutoTable?.finalY ?? 85) + 10;
  if (nextY > 250) {
    doc.addPage();
    nextY = 18;
  }

  const filterNote =
    statusFilter === 'present'
      ? ' (Attended Classes Only)'
      : statusFilter === 'absent'
      ? ' (Missed Classes Only)'
      : '';

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Individual Classes Attendance Log${filterNote} (${filteredHistory.length})`, 14, nextY);

  const historyBody =
    filteredHistory.length > 0
      ? filteredHistory.map((entry, idx) => {
          const [y, m, d] = entry.date.split('-').map(Number);
          const weekday =
            y && m && d
              ? new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short' })
              : '—';
          return [
            String(idx + 1),
            entry.date,
            weekday,
            entry.subjectName,
            entry.teacher || '—',
            entry.status === 'present' ? 'Present' : 'Absent',
          ];
        })
      : [['—', '—', '—', 'No matching classes recorded', '—', '—']];

  autoTable(doc, {
    startY: nextY + 3,
    head: [['S.No', 'Date', 'Day', 'Subject', 'Faculty', 'Status']],
    body: historyBody,
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: statusFilter === 'present' ? [22, 101, 52] : [37, 99, 235],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center' },
      1: { cellWidth: 24, halign: 'center' },
      2: { cellWidth: 16, halign: 'center' },
      3: { cellWidth: 'auto', fontStyle: 'bold' },
      4: { cellWidth: 36 },
      5: { cellWidth: 22, halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 5) {
        const val = String(data.cell.raw);
        if (val === 'Present') {
          data.cell.styles.textColor = [5, 150, 105];
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'Absent') {
          data.cell.styles.textColor = [220, 38, 38];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
    didDrawPage: (data) => drawFooter(data.pageNumber),
  });

  const statusSuffix =
    statusFilter === 'present' ? '_Attended' : statusFilter === 'absent' ? '_Absent' : '';
  const filename = `Student_${sanitizeFileSegment(student.rollNo)}_${sanitizeFileSegment(student.name)}${statusSuffix}_${getTodayISO()}.pdf`;
  doc.save(filename);
  return filename;
}
