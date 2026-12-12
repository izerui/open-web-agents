// @ts-nocheck
"use client";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import {
  ChevronRightIcon,
  FileIcon,
  FolderIcon,
  FolderOpenIcon,
} from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

/**
 * default 组件库原样:展开箭头、子项左侧竖线、等宽字。
 * plain   原型对话页工作区文件树(.ch-ftree):没有展开箭头和竖线,子项缩进 22px,
 *         行 32px 高、8px 圆角、图标与名字间 8px;悬停浅灰,按下更深,选中浅橙底深橙字 500。
 *         plain 下点目录行本身就展开 / 收起。
 */
export type FileTreeVariant = "default" | "plain";

/** plain 的行样式(原型 .ch-ftree .f) */
const PLAIN_ROW =
  "flex min-h-8 w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-surface-hover active:bg-surface-hover-strong";
const PLAIN_ON = "bg-surface-selected font-medium text-primary-hover hover:bg-surface-selected";

interface FileTreeContextType {
  variant: FileTreeVariant;
  expandedPaths: Set<string>;
  togglePath: (path: string) => void;
  selectedPath?: string;
  onSelect?: (path: string) => void;
}

// Default noop for context default value
// oxlint-disable-next-line eslint(no-empty-function)
const noop = () => {};

const FileTreeContext = createContext<FileTreeContextType>({
  variant: "default",
  // oxlint-disable-next-line eslint-plugin-unicorn(no-new-builtin)
  expandedPaths: new Set(),
  togglePath: noop,
});

export type FileTreeProps = Omit<HTMLAttributes<HTMLDivElement>, "onSelect"> & {
  /** 外观,见 FileTreeVariant;默认 default */
  variant?: FileTreeVariant;
  expanded?: Set<string>;
  defaultExpanded?: Set<string>;
  selectedPath?: string;
  onSelect?: (path: string) => void;
  onExpandedChange?: (expanded: Set<string>) => void;
};

export const FileTree = ({
  variant = "default",
  expanded: controlledExpanded,
  defaultExpanded = new Set(),
  selectedPath,
  onSelect,
  onExpandedChange,
  className,
  children,
  ...props
}: FileTreeProps) => {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const expandedPaths = controlledExpanded ?? internalExpanded;

  const togglePath = useCallback(
    (path: string) => {
      const newExpanded = new Set(expandedPaths);
      if (newExpanded.has(path)) {
        newExpanded.delete(path);
      } else {
        newExpanded.add(path);
      }
      setInternalExpanded(newExpanded);
      onExpandedChange?.(newExpanded);
    },
    [expandedPaths, onExpandedChange]
  );

  const contextValue = useMemo(
    () => ({ variant, expandedPaths, onSelect, selectedPath, togglePath }),
    [variant, expandedPaths, onSelect, selectedPath, togglePath]
  );

  return (
    <FileTreeContext.Provider value={contextValue}>
      <div
        className={cn(
          variant === "plain" ? "text-sm" : "rounded-md border bg-background font-mono text-sm",
          className
        )}
        role="tree"
        {...props}
      >
        <div className={variant === "plain" ? undefined : "p-2"}>{children}</div>
      </div>
    </FileTreeContext.Provider>
  );
};

export type FileTreeIconProps = HTMLAttributes<HTMLSpanElement>;

export const FileTreeIcon = ({
  className,
  children,
  ...props
}: FileTreeIconProps) => (
  <span className={cn("shrink-0", className)} {...props}>
    {children}
  </span>
);

export type FileTreeNameProps = HTMLAttributes<HTMLSpanElement>;

export const FileTreeName = ({
  className,
  children,
  ...props
}: FileTreeNameProps) => (
  <span className={cn("truncate", className)} {...props}>
    {children}
  </span>
);

interface FileTreeFolderContextType {
  path: string;
  name: string;
  isExpanded: boolean;
}

const FileTreeFolderContext = createContext<FileTreeFolderContextType>({
  isExpanded: false,
  name: "",
  path: "",
});

export type FileTreeFolderProps = HTMLAttributes<HTMLDivElement> & {
  path: string;
  name: string;
  /** 可选:名字右侧的附加信息(如子项数) */
  meta?: ReactNode;
};

export const FileTreeFolder = ({
  path,
  name,
  meta,
  className,
  children,
  ...props
}: FileTreeFolderProps) => {
  const { variant, expandedPaths, togglePath, selectedPath, onSelect } =
    useContext(FileTreeContext);
  const isExpanded = expandedPaths.has(path);
  const isSelected = selectedPath === path;
  const plain = variant === "plain";

  const handleOpenChange = useCallback(() => {
    togglePath(path);
  }, [togglePath, path]);

  const handleSelect = useCallback(() => {
    onSelect?.(path);
  }, [onSelect, path]);

  const folderContextValue = useMemo(
    () => ({ isExpanded, name, path }),
    [isExpanded, name, path]
  );

  return (
    <FileTreeFolderContext.Provider value={folderContextValue}>
      <Collapsible onOpenChange={handleOpenChange} open={isExpanded}>
        <div
          className={cn("", className)}
          role="treeitem"
          tabIndex={0}
          {...props}
        >
          {plain ? (
            <CollapsibleTrigger asChild>
              <button
                className={cn(PLAIN_ROW, isSelected && PLAIN_ON)}
                onClick={handleSelect}
                type="button"
              >
                <FileTreeIcon>
                  {isExpanded ? (
                    <FolderOpenIcon className="size-[15px]" />
                  ) : (
                    <FolderIcon className="size-[15px]" />
                  )}
                </FileTreeIcon>
                <FileTreeName>{name}</FileTreeName>
                {meta}
              </button>
            </CollapsibleTrigger>
          ) : (
            <div
              className={cn(
                "flex w-full items-center gap-1 rounded-sm px-2 py-1 text-left transition-colors hover:bg-muted/50",
                isSelected && "bg-muted"
              )}
            >
              <CollapsibleTrigger asChild>
                <button
                  className="flex shrink-0 cursor-pointer items-center border-none bg-transparent p-0"
                  type="button"
                >
                  <ChevronRightIcon
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform",
                      isExpanded && "rotate-90"
                    )}
                  />
                </button>
              </CollapsibleTrigger>
              <button
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-none bg-transparent p-0 text-left"
                onClick={handleSelect}
                type="button"
              >
                <FileTreeIcon>
                  {isExpanded ? (
                    <FolderOpenIcon className="size-4 text-muted-foreground" />
                  ) : (
                    <FolderIcon className="size-4 text-muted-foreground" />
                  )}
                </FileTreeIcon>
                <FileTreeName>{name}</FileTreeName>
                {meta}
              </button>
            </div>
          )}
          <CollapsibleContent>
            <div className={plain ? "pl-[22px]" : "ml-4 border-l pl-2"}>{children}</div>
          </CollapsibleContent>
        </div>
      </Collapsible>
    </FileTreeFolderContext.Provider>
  );
};

interface FileTreeFileContextType {
  path: string;
  name: string;
}

const FileTreeFileContext = createContext<FileTreeFileContextType>({
  name: "",
  path: "",
});

export type FileTreeFileProps = HTMLAttributes<HTMLDivElement> & {
  path: string;
  name: string;
  icon?: ReactNode;
};

export const FileTreeFile = ({
  path,
  name,
  icon,
  className,
  children,
  ...props
}: FileTreeFileProps) => {
  const { variant, selectedPath, onSelect } = useContext(FileTreeContext);
  const isSelected = selectedPath === path;
  const plain = variant === "plain";

  const handleClick = useCallback(() => {
    onSelect?.(path);
  }, [onSelect, path]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        onSelect?.(path);
      }
    },
    [onSelect, path]
  );

  const fileContextValue = useMemo(() => ({ name, path }), [name, path]);

  return (
    <FileTreeFileContext.Provider value={fileContextValue}>
      <div
        className={cn(
          plain
            ? cn("cursor-pointer", PLAIN_ROW, isSelected && PLAIN_ON)
            : cn(
                "flex cursor-pointer items-center gap-1 rounded-sm px-2 py-1 transition-colors hover:bg-muted/50",
                isSelected && "bg-muted"
              ),
          className
        )}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        role="treeitem"
        tabIndex={0}
        {...props}
      >
        {children ??
          (plain ? (
            <>
              <FileTreeIcon>{icon ?? <FileIcon className="size-[15px]" />}</FileTreeIcon>
              <FileTreeName>{name}</FileTreeName>
            </>
          ) : (
            <>
              {/* Spacer for alignment */}
              <span className="size-4 shrink-0" />
              <FileTreeIcon>
                {icon ?? <FileIcon className="size-4 text-muted-foreground" />}
              </FileTreeIcon>
              <FileTreeName>{name}</FileTreeName>
            </>
          ))}
      </div>
    </FileTreeFileContext.Provider>
  );
};

export type FileTreeActionsProps = HTMLAttributes<HTMLDivElement>;

const stopPropagation = (e: React.SyntheticEvent) => e.stopPropagation();

export const FileTreeActions = ({
  className,
  children,
  ...props
}: FileTreeActionsProps) => (
  <div
    className={cn("ml-auto flex items-center gap-1", className)}
    onClick={stopPropagation}
    onKeyDown={stopPropagation}
    role="group"
    {...props}
  >
    {children}
  </div>
);
