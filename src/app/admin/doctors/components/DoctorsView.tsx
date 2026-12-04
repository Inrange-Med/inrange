"use client";

/*
  /admin/doctors: the roster, active doctors first. "Add doctor" opens the form above the list;
  Edit opens the same form in place of that doctor's row. A saved doctor replaces their row at once.
  Hours opens their working hours in place of the row; a doctor just added goes straight there, since
  the next thing they need is their hours (3 Dec 2026 call).
*/

import { useEffect, useState } from "react";
import { Plus } from "@phosphor-icons/react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import PageHead from "@/components/ui/PageHead";
import { useApiResource } from "@/hooks/useApiResource";
import { listDoctors } from "@/services/adminService";
import type { AdminDoctor } from "@/types/admin";
import DoctorForm from "./DoctorForm";
import DoctorHours from "./DoctorHours";
import DoctorRow from "./DoctorRow";
import adminStyles from "@/components/ui/styles/StaffSurfaces.module.css";

const rosterOrder = (a: AdminDoctor, b: AdminDoctor) =>
  Number(b.active) - Number(a.active) || a.fullName.localeCompare(b.fullName);

export default function DoctorsView() {
  const doctors = useApiResource("admin-doctors", listDoctors);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [hoursFor, setHoursFor] = useState<number | null>(null);

  const saved = (doctor: AdminDoctor, created = false) => {
    const others = (doctors.data ?? []).filter(
      (entry) => entry.id !== doctor.id,
    );
    doctors.setData([...others, doctor]);
    setEditing(null);
    if (created) setHoursFor(doctor.id);
  };

  // a doctor just added can sit far down the list: their hours come into view
  useEffect(() => {
    if (hoursFor)
      document
        .getElementById(`doctor-hours-${hoursFor}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [hoursFor]);

  const list = [...(doctors.data ?? [])].sort(rosterOrder);

  return (
    <main className={adminStyles.page}>
      <PageHead
        className={adminStyles.pageHead}
        title="Doctors"
        action={
          editing !== "new" && (
            <button
              type="button"
              className={`btn btn--ghost ${adminStyles.ghostSm}`}
              onClick={() => setEditing("new")}
            >
              <Plus size={16} aria-hidden="true" />
              Add doctor
            </button>
          )
        }
      />
      {doctors.error && !doctors.data ? (
        <ErrorNotice message={doctors.error} onRetry={doctors.reload} />
      ) : !doctors.data ? (
        <LoadingSkeleton />
      ) : (
        <div className={`${adminStyles.stack} ${adminStyles.stackWide}`}>
          {editing === "new" && (
            <section
              className={`${adminStyles.panel} ${adminStyles.narrow}`}
              aria-labelledby="doctors-add-h"
            >
              <div className={adminStyles.panelHead}>
                <h2 id="doctors-add-h" className={adminStyles.h2}>
                  Add doctor
                </h2>
              </div>
              <DoctorForm
                doctor={null}
                onSaved={saved}
                onCancel={() => setEditing(null)}
              />
            </section>
          )}
          <section
            className={adminStyles.panel}
            aria-labelledby="doctors-roster-h"
          >
            <div className={adminStyles.panelHead}>
              <h2 id="doctors-roster-h" className={adminStyles.h2}>
                All doctors
              </h2>
              <span className={`${adminStyles.count} num`}>{list.length}</span>
            </div>
            {list.length === 0 ? (
              <p className={adminStyles.empty}>No doctors yet.</p>
            ) : (
              <div className={adminStyles.roster}>
                <div className={adminStyles.listHead} aria-hidden="true">
                  <span>Doctor</span>
                  <span>Reg. no.</span>
                  <span>Mobile</span>
                  <span>Fee</span>
                  <span>Hours</span>
                  <span>Upcoming</span>
                  <span />
                </div>
                <ul className={adminStyles.plist}>
                  {list.map((doctor) =>
                    hoursFor === doctor.id ? (
                      <li
                        key={doctor.id}
                        id={`doctor-hours-${doctor.id}`}
                        className={`${adminStyles.item} ${adminStyles.editing}`}
                      >
                        <strong className={adminStyles.name}>
                          Hours for {doctor.fullName}
                        </strong>
                        <DoctorHours
                          doctor={doctor}
                          onSaved={() => {
                            setHoursFor(null);
                            doctors.reload();
                          }}
                          onClose={() => setHoursFor(null)}
                        />
                      </li>
                    ) : editing === doctor.id ? (
                      <li
                        key={doctor.id}
                        className={`${adminStyles.item} ${adminStyles.editing}`}
                      >
                        <strong className={adminStyles.name}>
                          Edit {doctor.fullName}
                        </strong>
                        <DoctorForm
                          doctor={doctor}
                          onSaved={saved}
                          onCancel={() => setEditing(null)}
                        />
                      </li>
                    ) : (
                      <DoctorRow
                        key={doctor.id}
                        doctor={doctor}
                        onEdit={() => {
                          setHoursFor(null);
                          setEditing(doctor.id);
                        }}
                        onHours={() => {
                          setEditing(null);
                          setHoursFor(doctor.id);
                        }}
                        onSaved={saved}
                      />
                    ),
                  )}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
